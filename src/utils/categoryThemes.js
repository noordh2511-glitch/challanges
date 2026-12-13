/**
 * سجل الأعلام والأيقونات والألوان التلقائية للفئات الرئيسية وبطاقات الدول العربية الـ 22 (Pack 20)
 * - يوفّر هوية بصرية موحّدة (أيقونة/علم + لون تمييز accent + تدرّج متوافق مع الثيمات الثلاثة)
 * - يتعرّف تلقائياً على جميع الدول العربية الـ 22 بأي صيغة عربية (بهمزة أو بدون همزة، مع أو بدون «ال» التعريف)
 * - يولّد هوية احتياطية حتمية (Deterministic Fallback) لأي فئة رئيسية جديدة تُضاف مستقبلاً في الشيت
 */
(function () {
  "use strict";

  function normalizeArabic(text) {
    if (typeof text !== "string") return "";
    return text
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s-]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function stripLeadingAl(normText) {
    const s = String(normText || "").trim();
    if (!s) return "";
    return s.startsWith("ال") && s.length > 3 ? s.slice(2).trim() : s;
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "#38bdf8").replace("#", "").trim();
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
    const num = parseInt(full, 16);
    if (!Number.isFinite(num)) return `rgba(56, 189, 248, ${alpha})`;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function buildGradient(accent) {
    return `linear-gradient(145deg, ${hexToRgba(accent, 0.24)} 0%, ${hexToRgba(accent, 0.08)} 55%, rgba(15, 23, 42, 0.42) 100%)`;
  }

  function makeEntry(raw) {
    const accent = raw.accent || raw.color || "#38bdf8";
    return Object.freeze({
      id: raw.id,
      label: raw.label,
      icon: raw.icon,
      color: accent,
      accent,
      gradient: raw.gradient || buildGradient(accent),
      image: typeof raw.image === "string" ? raw.image : "",
      coverImage: typeof raw.coverImage === "string" ? raw.coverImage : "",
      coverFallback: typeof raw.coverFallback === "string" ? raw.coverFallback : "",
      isCountry: Boolean(raw.isCountry),
      order: Number(raw.order) || 100,
      aliases: Object.freeze(Array.isArray(raw.aliases) ? raw.aliases : []),
      subGroups: Object.freeze(Array.isArray(raw.subGroups) ? raw.subGroups : [])
    });
  }

  /* =========================================================
     المجموعات الفرعية (التبويبات) للمجموعة المجمّعة «أفلام ومسلسلات»
     ========================================================= */
  const MOVIES_SERIES_SUBGROUPS = Object.freeze([
    Object.freeze({
      id: "egyptian-art",
      label: "الفن المصري",
      icon: "🇪🇬",
      color: "#f59e0b",
      parentMainId: "movies-series",
      aliases: Object.freeze([
        "egyptian-art",
        "egyptian-cinema",
        "الفن المصري",
        "فن مصري",
        "السينما المصرية",
        "الفن والسينما المصرية",
        "أفلام مصرية",
        "افلام مصريه",
        "مسلسلات مصرية",
        "مسلسلات مصريه"
      ])
    }),
    Object.freeze({
      id: "syrian-art",
      label: "الفن السوري",
      icon: "🇸🇾",
      color: "#e11d48",
      parentMainId: "movies-series",
      aliases: Object.freeze([
        "syrian-art",
        "syrian-drama",
        "الفن السوري",
        "فن سوري",
        "الدراما السورية",
        "دراما سورية",
        "مسلسلات سورية",
        "مسلسلات سوريه",
        "أفلام سورية",
        "افلام سوريه"
      ])
    }),
    Object.freeze({
      id: "foreign-cinema",
      label: "مسلسلات وأفلام أجنبية",
      icon: "🍿",
      color: "#8b5cf6",
      parentMainId: "movies-series",
      aliases: Object.freeze([
        "foreign-cinema",
        "world-cinema",
        "world-cinema-anime",
        "مسلسلات وأفلام أجنبية",
        "مسلسلات وافلام اجنبية",
        "مسلسلات وأفلام اجنبية",
        "أفلام ومسلسلات أجنبية",
        "افلام ومسلسلات اجنبية",
        "السينما العالمية",
        "سينما عالمية",
        "السينما العالمية والأنمي",
        "السينما العالمية والانمي",
        "أفلام أجنبية",
        "افلام اجنبية",
        "مسلسلات أجنبية",
        "مسلسلات اجنبية"
      ])
    })
  ]);

  /* =========================================================
     أ) سجل الفئات الفرعية الـ 22 داخل مجموعة «الدول العربية» (الأردن أولاً)
     ========================================================= */
  const ARAB_COUNTRY_SUBCATEGORIES = Object.freeze(
    [
      {
        id: "jordan",
        name: "الأردن",
        icon: "🇯🇴",
        accent: "#ef4444",
        order: 1,
        region: "levant",
        description: "تاريخ ومعالم وثقافة المملكة الأردنية الهاشمية",
        aliases: ["jordan", "jo", "country-jordan", "الأردن", "الاردن", "اردن", "المملكة الأردنية الهاشمية", "المملكه الاردنيه"]
      },
      {
        id: "palestine",
        name: "فلسطين",
        icon: "🇵🇸",
        accent: "#22c55e",
        order: 2,
        region: "levant",
        description: "مدن ومعالم وتاريخ وتراث فلسطين",
        aliases: ["palestine", "ps", "country-palestine", "فلسطين", "دولة فلسطين", "القدس وفلسطين"]
      },
      {
        id: "saudi_arabia",
        name: "السعودية",
        icon: "🇸🇦",
        accent: "#10b981",
        order: 3,
        region: "gulf",
        description: "تاريخ ومعالم وثقافة المملكة العربية السعودية",
        aliases: ["saudi_arabia", "saudi-arabia", "saudi", "ksa", "sa", "country-saudi", "السعودية", "السعوديه", "سعودية", "سعوديه", "المملكة العربية السعودية", "المملكه العربيه السعوديه"]
      },
      {
        id: "egypt",
        name: "مصر",
        icon: "🇪🇬",
        accent: "#f59e0b",
        order: 4,
        region: "nile",
        description: "حضارة ومعالم وتاريخ وثقافة مصر",
        aliases: ["egypt", "eg", "country-egypt", "مصر", "جمهورية مصر العربية", "ام الدنيا", "أم الدنيا"]
      },
      {
        id: "syria",
        name: "سوريا",
        icon: "🇸🇾",
        accent: "#e11d48",
        order: 5,
        region: "levant",
        description: "مدن وحضارة وتاريخ وثقافة سوريا",
        aliases: ["syria", "sy", "country-syria", "سوريا", "سوريه", "سورية", "الجمهورية العربية السورية"]
      },
      {
        id: "lebanon",
        name: "لبنان",
        icon: "🇱🇧",
        accent: "#dc2626",
        order: 6,
        region: "levant",
        description: "معالم وتاريخ وثقافة وفنون لبنان",
        aliases: ["lebanon", "lb", "country-lebanon", "لبنان", "الجمهورية اللبنانية"]
      },
      {
        id: "iraq",
        name: "العراق",
        icon: "🇮🇶",
        accent: "#b91c1c",
        order: 7,
        region: "levant",
        description: "حضارة الرافدين ومدن وتاريخ العراق",
        aliases: ["iraq", "iq", "country-iraq", "العراق", "عراق", "جمهورية العراق", "بلاد الرافدين"]
      },
      {
        id: "uae",
        name: "الإمارات",
        icon: "🇦🇪",
        accent: "#14b8a6",
        order: 8,
        region: "gulf",
        description: "إمارات ومعالم وإنجازات دولة الإمارات العربية المتحدة",
        aliases: ["uae", "ae", "emirates", "country-uae", "الإمارات", "الامارات", "امارات", "إمارات", "الإمارات العربية المتحدة", "الامارات العربيه المتحده"]
      },
      {
        id: "kuwait",
        name: "الكويت",
        icon: "🇰🇼",
        accent: "#06b6d4",
        order: 9,
        region: "gulf",
        description: "تاريخ وتراث ومعالم وثقافة دولة الكويت",
        aliases: ["kuwait", "kw", "country-kuwait", "الكويت", "كويت", "دولة الكويت"]
      },
      {
        id: "qatar",
        name: "قطر",
        icon: "🇶🇦",
        accent: "#9f1239",
        order: 10,
        region: "gulf",
        description: "معالم وتاريخ وثقافة وإنجازات دولة قطر",
        aliases: ["qatar", "qa", "country-qatar", "قطر", "دولة قطر"]
      },
      {
        id: "bahrain",
        name: "البحرين",
        icon: "🇧🇭",
        accent: "#e11d48",
        order: 11,
        region: "gulf",
        description: "تاريخ وتراث ومعالم مملكة البحرين",
        aliases: ["bahrain", "bh", "country-bahrain", "البحرين", "بحرين", "مملكة البحرين"]
      },
      {
        id: "oman",
        name: "عُمان",
        icon: "🇴🇲",
        accent: "#059669",
        order: 12,
        region: "gulf",
        description: "تاريخ وتراث وطبيعة سلطنة عُمان",
        aliases: ["oman", "om", "country-oman", "عمان", "عُمان", "سلطنة عمان", "سلطنة عُمان"]
      },
      {
        id: "yemen",
        name: "اليمن",
        icon: "🇾🇪",
        accent: "#dc2626",
        order: 13,
        region: "gulf",
        description: "تاريخ وحضارة وتراث ومدن اليمن",
        aliases: ["yemen", "ye", "country-yemen", "اليمن", "يمن", "الجمهورية اليمنية"]
      },
      {
        id: "morocco",
        name: "المغرب",
        icon: "🇲🇦",
        accent: "#ef4444",
        order: 14,
        region: "maghreb",
        description: "مدن وتاريخ وتراث وثقافة المملكة المغربية",
        aliases: ["morocco", "ma", "country-morocco", "المغرب", "مغرب", "المملكة المغربية"]
      },
      {
        id: "algeria",
        name: "الجزائر",
        icon: "🇩🇿",
        accent: "#16a34a",
        order: 15,
        region: "maghreb",
        description: "تاريخ ومعالم وثقافة الجمهورية الجزائرية",
        aliases: ["algeria", "dz", "country-algeria", "الجزائر", "جزائر", "الجمهورية الجزائرية"]
      },
      {
        id: "tunisia",
        name: "تونس",
        icon: "🇹🇳",
        accent: "#f43f5e",
        order: 16,
        region: "maghreb",
        description: "تاريخ قرطاج ومدن وثقافة تونس",
        aliases: ["tunisia", "tn", "country-tunisia", "تونس", "الجمهورية التونسية"]
      },
      {
        id: "libya",
        name: "ليبيا",
        icon: "🇱🇾",
        accent: "#10b981",
        order: 17,
        region: "maghreb",
        description: "تاريخ وآثار ومدن وثقافة ليبيا",
        aliases: ["libya", "ly", "country-libya", "ليبيا", "دولة ليبيا"]
      },
      {
        id: "sudan",
        name: "السودان",
        icon: "🇸🇩",
        accent: "#0d9488",
        order: 18,
        region: "nile",
        description: "حضارة النوبة وتاريخ وثقافة السودان",
        aliases: ["sudan", "sd", "country-sudan", "السودان", "سودان", "جمهورية السودان"]
      },
      {
        id: "mauritania",
        name: "موريتانيا",
        icon: "🇲🇷",
        accent: "#16a34a",
        order: 19,
        region: "maghreb",
        description: "تاريخ شنقيط وتراث وثقافة موريتانيا",
        aliases: ["mauritania", "mr", "country-mauritania", "موريتانيا", "موريطانيا", "الجمهورية الإسلامية الموريتانية"]
      },
      {
        id: "somalia",
        name: "الصومال",
        icon: "🇸🇴",
        accent: "#38bdf8",
        order: 20,
        region: "horn",
        description: "جغرافيا وتاريخ وثقافة الصومال",
        aliases: ["somalia", "so", "country-somalia", "الصومال", "صومال", "جمهورية الصومال"]
      },
      {
        id: "djibouti",
        name: "جيبوتي",
        icon: "🇩🇯",
        accent: "#0ea5e9",
        order: 21,
        region: "horn",
        description: "جغرافيا ومعالم وثقافة جيبوتي",
        aliases: ["djibouti", "dj", "country-djibouti", "جيبوتي", "جمهورية جيبوتي"]
      },
      {
        id: "comoros",
        name: "جزر القمر",
        icon: "🇰🇲",
        accent: "#22c55e",
        order: 22,
        region: "horn",
        description: "جغرافيا وتراث وثقافة جزر القمر",
        aliases: ["comoros", "km", "country-comoros", "جزر القمر", "القمر", "اتحاد جزر القمر"]
      }
    ].map((c) =>
      Object.freeze({
        ...c,
        label: c.name,
        color: c.accent,
        group: "arab-countries",
        mainCategory: "arab-countries",
        isCountry: true,
        isArabCountrySubcategory: true,
        aliases: Object.freeze(c.aliases)
      })
    )
  );

  const ARAB_COUNTRY_BY_ID = new Map();
  const ARAB_COUNTRY_BY_KEY = new Map();
  ARAB_COUNTRY_SUBCATEGORIES.forEach((entry) => {
    const idLower = entry.id.toLowerCase();
    ARAB_COUNTRY_BY_ID.set(idLower, entry);
    const keys = [entry.id, entry.name, ...entry.aliases];
    keys.forEach((raw) => {
      const lower = String(raw || "").trim().toLowerCase();
      if (lower && !ARAB_COUNTRY_BY_ID.has(lower)) {
        ARAB_COUNTRY_BY_ID.set(lower, entry);
      }
      const norm = normalizeArabic(raw);
      if (norm && !ARAB_COUNTRY_BY_KEY.has(norm)) {
        ARAB_COUNTRY_BY_KEY.set(norm, entry);
      }
      const noAl = stripLeadingAl(norm);
      if (noAl && !ARAB_COUNTRY_BY_KEY.has(noAl)) {
        ARAB_COUNTRY_BY_KEY.set(noAl, entry);
      }
    });
  });

  function getArabCountryMeta(rawIdOrName) {
    const raw = typeof rawIdOrName === "string" ? rawIdOrName.trim() : "";
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (ARAB_COUNTRY_BY_ID.has(lower)) return ARAB_COUNTRY_BY_ID.get(lower);
    const norm = normalizeArabic(raw);
    if (norm && ARAB_COUNTRY_BY_KEY.has(norm)) return ARAB_COUNTRY_BY_KEY.get(norm);
    const noAl = stripLeadingAl(norm);
    if (noAl && ARAB_COUNTRY_BY_KEY.has(noAl)) return ARAB_COUNTRY_BY_KEY.get(noAl);
    return null;
  }

  function resolveArabCountryId(rawIdOrName) {
    const hit = getArabCountryMeta(rawIdOrName);
    return hit ? hit.id : null;
  }

  function isArabCountryCategoryId(rawId) {
    const raw = typeof rawId === "string" ? rawId.trim().toLowerCase() : "";
    if (!raw) return false;
    return ARAB_COUNTRY_SUBCATEGORIES.some((c) => c.id === raw);
  }

  /* توافق خلفي مع السجل السابق */
  const ARAB_COUNTRIES = Object.freeze(
    ARAB_COUNTRY_SUBCATEGORIES.filter((c) => c.id !== "jordan").map((c) =>
      makeEntry({
        id: `country-${c.id === "saudi_arabia" ? "saudi" : c.id}`,
        label: c.name,
        icon: c.icon,
        accent: c.accent,
        order: 20 + c.order,
        aliases: c.aliases,
        isCountry: true
      })
    )
  );

  /* =========================================================
     ب) الفئات الرئيسية الموسّعة والمرجعية (مع التوافق التام مع الفئات الحالية)
     ========================================================= */
  const MAIN_THEMES = Object.freeze(
    [
      { id: "custom-packs", label: "فئاتي الخاصة", icon: "✨", accent: "#f59e0b", order: 1, aliases: ["فئاتي الخاصة", "فئات خاصة", "فئاتي", "custom", "custom-packs"] },
      {
        id: "movies-series",
        label: "أفلام ومسلسلات",
        icon: "🎬",
        accent: "#ec4899",
        order: 9,
        subGroups: MOVIES_SERIES_SUBGROUPS,
        aliases: [
          "أفلام ومسلسلات",
          "افلام ومسلسلات",
          "مسلسلات وأفلام",
          "مسلسلات وافلام",
          "movies-series",
          "movies",
          "series"
        ]
      },
      {
        id: "arab-countries",
        label: "الدول العربية",
        icon: "🌍",
        accent: "#10b981",
        order: 10,
        aliases: [
          "الدول العربية",
          "الدول العربيه",
          "دول عربية",
          "دول عربيه",
          "الوطن العربي",
          "العالم العربي",
          "arab-countries",
          "arab_countries",
          "arab countries",
          "countries"
        ]
      },
      { id: "arab-drama", label: "الدراما العربية", icon: "📺", accent: "#a855f7", order: 11, aliases: ["الدراما العربية", "دراما عربية", "مسلسلات عربية", "الدراما والمسلسلات العربية"] },
      { id: "jordan", label: "الأردن", icon: "🇯🇴", accent: "#ef4444", isCountry: true, order: 12, aliases: ["الأردن", "الاردن", "اردن", "المملكة الأردنية الهاشمية", "المملكه الاردنيه", "الأردن والعرب", "jordan"] },
      { id: "islamic", label: "إسلاميات", icon: "🕌", accent: "#14b8a6", order: 13, aliases: ["إسلاميات", "اسلاميات", "إسلامي", "اسلامي", "ثقافة إسلامية", "ثقافه اسلاميه", "تاريخ إسلامي", "إسلاميات وتاريخ إسلامي", "islamic"] },
      {
        id: "football",
        label: "كرة القدم",
        icon: "⚽",
        accent: "#16a34a",
        order: 14,
        image: "/images/groups/football.webp",
        coverFallback: "https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=720&h=468&fit=crop&q=74&fm=webp",
        aliases: [
          "كرة القدم",
          "كره القدم",
          "كرة قدم",
          "كره قدم",
          "كورة",
          "فوتبول",
          "football",
          "soccer"
        ]
      },
      { id: "sports", label: "رياضات أخرى", icon: "🏅", accent: "#10b981", order: 15, aliases: ["رياضات أخرى", "رياضات اخرى", "الرياضة", "الرياضه", "رياضة", "رياضه", "sports"] },
      { id: "sports-life", label: "رياضات أخرى", icon: "🏅", accent: "#10b981", order: 15, aliases: ["sports-life", "رياضة ولايف ستايل", "رياضه ولايف ستايل"] },
      { id: "lifestyle", label: "لايف ستايل", icon: "✨", accent: "#f59e0b", order: 16, aliases: ["لايف ستايل", "لايفستايل", "أسلوب حياة", "اسلوب حياه", "مأكولات وسيارات ولايف ستايل", "lifestyle"] },
      { id: "music-songs", label: "الموسيقى والأغاني", icon: "🎵", accent: "#8b5cf6", order: 16, aliases: ["الموسيقى والأغاني", "الموسيقي والاغاني", "موسيقى وأغاني", "أغاني", "موسيقى"] },
      { id: "geo-science-culture", label: "جغرافيا وعلوم وثقافة عامة", icon: "🌍", accent: "#06b6d4", order: 17, aliases: ["جغرافيا وعلوم وثقافة عامة", "ثقافة عامة وعلوم وجغرافيا", "ثقافة وجغرافيا وعلوم"] },
      { id: "tech-cars-trend", label: "التكنولوجيا والسيارات والتريند", icon: "🎮", accent: "#6366f1", order: 18, aliases: ["التكنولوجيا والسيارات والتريند", "تكنولوجيا وسيارات وتريند", "تقنية وسيارات", "ألعاب وتقنية"] },

      // فئات المجموعات المرجعية الحالية لضمان استقرار البنك المدمج 100%
      { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍", accent: "#06b6d4", order: 51, aliases: ["ثقافة وجغرافيا وتاريخ", "ثقافه وجغرافيا وتاريخ"] },
      { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬", accent: "#8b5cf6", order: 52, aliases: ["علوم وتقنية وطب", "علوم وتقنيه وطب"] },
      { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬", accent: "#ec4899", order: 53, aliases: ["فنون وترفيه وذكريات"] },
      {
        id: "audio_challenge",
        label: "تحديات صوتية",
        icon: "🎵",
        accent: "#06b6d4",
        order: 54,
        image: "images/games/audio-challenge.webp",
        coverImage: "images/games/audio-challenge.webp",
        coverFallback: "images/games/audio-challenge.webp",
        aliases: ["audio_challenge", "audio-challenge", "audio", "تحديات صوتية", "تحديات صوتيه", "تحدي الصوت", "التحدي الصوتي"]
      },
      { id: "puzzles", label: "ألغاز وتحديات ذكاء", icon: "🧩", accent: "#f59e0b", order: 55, aliases: ["ألغاز وتحديات ذكاء", "الغاز وتحديات ذكاء"] },
      { id: "visual", label: "تحديات بصرية وصور", icon: "👁️", accent: "#6366f1", order: 56, aliases: ["تحديات بصرية وصور", "تحديات بصريه وصور"] },
      { id: "charades", label: "من غير كلام", icon: "🎭", accent: "#f97316", order: 57, aliases: ["من غير كلام", "تمثيل صامت"] },
      { id: "general-misc", label: "منوّعات عامة", icon: "📚", accent: "#38bdf8", order: 999, aliases: ["منوّعات عامة", "منوعات عامة", "منوعات", "عام"] }
    ].map(makeEntry)
  );

  const ALL_THEMES = Object.freeze([...MAIN_THEMES, ...ARAB_COUNTRIES]);

  const BY_ID = new Map();
  const BY_KEY = new Map();
  const SUBGROUP_BY_ID = new Map();
  const SUBGROUP_BY_KEY = new Map();

  ALL_THEMES.forEach((entry) => {
    BY_ID.set(entry.id.toLowerCase(), entry);
    const allNames = [entry.label, ...entry.aliases];
    allNames.forEach((name) => {
      const n = normalizeArabic(name);
      if (!n) return;
      if (!BY_KEY.has(n)) BY_KEY.set(n, entry);
      const noAl = stripLeadingAl(n);
      if (noAl && !BY_KEY.has(noAl)) BY_KEY.set(noAl, entry);
    });

    if (Array.isArray(entry.subGroups) && entry.subGroups.length > 0) {
      entry.subGroups.forEach((sg) => {
        const sgIdLower = String(sg.id || "").toLowerCase();
        if (sgIdLower) {
          SUBGROUP_BY_ID.set(sgIdLower, sg);
          if (!BY_ID.has(sgIdLower)) BY_ID.set(sgIdLower, entry);
        }
        const sgNames = [sg.id, sg.label, ...(Array.isArray(sg.aliases) ? sg.aliases : [])];
        sgNames.forEach((name) => {
          const lowerRaw = String(name || "").trim().toLowerCase();
          if (lowerRaw && !SUBGROUP_BY_ID.has(lowerRaw)) {
            SUBGROUP_BY_ID.set(lowerRaw, sg);
          }
          const n = normalizeArabic(name);
          if (!n) return;
          if (!SUBGROUP_BY_KEY.has(n)) SUBGROUP_BY_KEY.set(n, sg);
          if (!BY_KEY.has(n)) BY_KEY.set(n, entry);
          const noAl = stripLeadingAl(n);
          if (noAl) {
            if (!SUBGROUP_BY_KEY.has(noAl)) SUBGROUP_BY_KEY.set(noAl, sg);
            if (!BY_KEY.has(noAl)) BY_KEY.set(noAl, entry);
          }
        });
      });
    }
  });

  const FALLBACK_PALETTE = Object.freeze([
    { accent: "#06b6d4", icon: "📂" },
    { accent: "#a855f7", icon: "🌟" },
    { accent: "#10b981", icon: "🧭" },
    { accent: "#f59e0b", icon: "🎯" },
    { accent: "#ec4899", icon: "🎨" },
    { accent: "#3b82f6", icon: "📘" },
    { accent: "#f97316", icon: "🔥" },
    { accent: "#14b8a6", icon: "💎" }
  ]);

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /**
   * إرجاع الهوية البصرية الموحّدة لأي فئة رئيسية أو دولة عربية، أو توليد هوية احتياطية حتمية
   */
  function resolveTheme(rawNameOrId, { fallbackIcon = "" } = {}) {
    const raw = typeof rawNameOrId === "string" ? rawNameOrId.trim() : "";
    if (!raw) return BY_ID.get("general-misc");

    const lower = raw.toLowerCase();
    if (BY_ID.has(lower)) return BY_ID.get(lower);

    const norm = normalizeArabic(raw);
    if (BY_KEY.has(norm)) return BY_KEY.get(norm);

    const noAl = stripLeadingAl(norm);
    if (noAl && BY_KEY.has(noAl)) return BY_KEY.get(noAl);

    // دعم المجموعات الرئيسية المخصّصة المنشأة من استوديو الأسئلة في Firebase
    try {
      const platform = typeof window !== "undefined" ? window.AlMaidanPlatform : null;
      if (platform && typeof platform.getAdminCategoryOverridesMap === "function") {
        const ovMap = platform.getAdminCategoryOverridesMap() || {};
        const keys = Object.keys(ovMap);
        for (let i = 0; i < keys.length; i++) {
          const ov = ovMap[keys[i]];
          if (!ov || typeof ov !== "object") continue;
          const isGrp = ov.entityType === "group" || String(ov.gameMode || "").toLowerCase() === "studio_group";
          if (!isGrp || ov.archived === true) continue;
          const gSlug = String(ov.groupSlug || String(ov.categoryId || keys[i]).replace(/^__group__/, "")).trim();
          const gLabel = String(ov.name || gSlug).trim();
          if (
            gSlug.toLowerCase() === lower ||
            normalizeArabic(gLabel) === norm ||
            (noAl && stripLeadingAl(normalizeArabic(gLabel)) === noAl)
          ) {
            return makeEntry({
              id: gSlug,
              label: gLabel,
              icon: String(ov.icon || fallbackIcon || "📁").trim(),
              accent: String(ov.color || "#06b6d4").trim(),
              isCountry: false,
              order: Number.isFinite(Number(ov.sortOrder)) ? Number(ov.sortOrder) : 180
            });
          }
        }
      }
    } catch (_e) {}

    // Fallback حتمي لأي فئة رئيسية جديدة تُضاف مستقبلاً في الشيت
    const h = hashString(norm || lower);
    const pick = FALLBACK_PALETTE[h % FALLBACK_PALETTE.length];
    const dynId = `main-${(norm || lower).replace(/\s+/g, "-")}`;
    return makeEntry({
      id: dynId,
      label: raw,
      icon: (typeof fallbackIcon === "string" && fallbackIcon.trim()) || pick.icon,
      accent: pick.accent,
      isCountry: false,
      order: 200 + (h % 500)
    });
  }

  function isArabCountry(rawNameOrId) {
    const theme = resolveTheme(rawNameOrId);
    return Boolean(theme && theme.isCountry);
  }

  function getOrderIndex(themeId) {
    const found = BY_ID.get(String(themeId || "").toLowerCase());
    return found ? found.order : 500;
  }

  function resolveSubGroup(rawNameOrId) {
    const raw = typeof rawNameOrId === "string" ? rawNameOrId.trim() : "";
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (SUBGROUP_BY_ID.has(lower)) return SUBGROUP_BY_ID.get(lower);
    const norm = normalizeArabic(raw);
    if (norm && SUBGROUP_BY_KEY.has(norm)) return SUBGROUP_BY_KEY.get(norm);
    const noAl = stripLeadingAl(norm);
    if (noAl && SUBGROUP_BY_KEY.has(noAl)) return SUBGROUP_BY_KEY.get(noAl);
    return null;
  }

  function getSubGroupsForMain(mainId) {
    const found = BY_ID.get(String(mainId || "").toLowerCase());
    return found && Array.isArray(found.subGroups) ? found.subGroups : [];
  }

  window.SeenJeemCategoryThemes = {
    ARAB_COUNTRIES,
    ARAB_COUNTRY_SUBCATEGORIES,
    MAIN_THEMES,
    ALL_THEMES,
    MOVIES_SERIES_SUBGROUPS,
    normalizeArabic,
    stripLeadingAl,
    resolveTheme,
    resolveSubGroup,
    getSubGroupsForMain,
    getArabCountryMeta,
    resolveArabCountryId,
    isArabCountryCategoryId,
    isArabCountry,
    getOrderIndex,
    buildGradient
  };
})();
