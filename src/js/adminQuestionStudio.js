/**
 * استوديو إدارة وبناء الأسئلة الذكي — منصة تعليلة (Admin Question & Category Studio)
 * ---------------------------------------------------------------------------------
 * صفحة مستقلة محمية بملء الشاشة تظهر للأدمن فقط (حساب المالك في Firebase Auth).
 * المميزات:
 * 1) إدارة كاملة للمجموعات الرئيسية والفئات الفرعية مع شريط «صحة الفئة»، النقل الفوري بين المجموعات،
 *    تعديل/إنشاء الفئات، رفع وضغط صورة الغلاف مع معاينة فورية، حالة الظهور (منشورة/مسودة)، الترتيب والأرشفة.
 * 2) 6 قوالب ذكية لإضافة/تعديل الأسئلة مع اختيار تلقائي حسب الفئة وحرية إضافة صور أو فيديو لأي فئة:
 *    - سؤال ثقافي قياسي
 *    - من أنا؟ (تحدي الـ 600 نقطة مع 3 تلميحات متدرجة وخصم ديناميكي)
 *    - من غير كلام (Charades بعدّ كلمات تلقائي وصياغة موحدة)
 *    - مشاهد الفيديو يوتيوب (مع مشغّل معاينة فوري لاختبار startTime / endTime / revealEndTime)
 *    - الصور البصرية (blur / zoom / memory / multi-image / spot-diff / differences مع معاينة حيّة)
 *    - الاستيراد الجماعي Bulk JSON (مع فحص تلقائي وكشف التكرار وتوزيع فوري على الفئات)
 * 3) متصفح وبحث وتعديل الأسئلة (في الفئة أو عبر البنك كله) + مدقق ذكي + معاينة طبق الأصل لشاشة اللاعب.
 * 4) حفظ فوري في Firebase Realtime Database + تصدير موحّد لملف taaleelah-bank.json.
 */
(function () {
  "use strict";

  const DEFAULT_COVER = "src/assets/brand/default-card-cover.webp";
  const MAX_COVER_BYTES = 85 * 1024;
  const MAX_Q_IMAGE_BYTES = 130 * 1024;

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
    // المجموعات الـ 12 الأساسية للبنك + مجموعة الدول العربية الـ 22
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
    // المجموعات التفصيلية الإضافية المتوافقة مع تعديلات اللعبة/Firebase
    { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎥", color: "#db2777", alwaysShow: false },
    { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444", alwaysShow: false },
    { id: "islamic", label: "إسلاميات", icon: "🕌", color: "#14b8a6", alwaysShow: false },
    { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981", alwaysShow: false },
    { id: "lifestyle", label: "لايف ستايل", icon: "✨", color: "#f59e0b", alwaysShow: false },
    { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8", alwaysShow: false },
    // قاعدة الأمان (Fallback): أي فئة لا يطابق حقلها القائمة المعروفة أو فارغ لا تُخفى أبداً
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

  const TEMPLATES = Object.freeze([
    { id: "standard", icon: "📝", label: "سؤال ثقافي قياسي", sub: "نص + صورة/فيديو اختياري" },
    { id: "who-am-i", icon: "🕵️", label: "من أنا؟ (600)", sub: "3 تلميحات بخصم متدرج" },
    { id: "charades", icon: "🎭", label: "من غير كلام", sub: "عدّ كلمات وصياغة تلقائية" },
    { id: "video", icon: "🎬", label: "مشهد فيديو يوتيوب", sub: "معاينة التوقيت قبل الحفظ" },
    { id: "visual", icon: "👁️", label: "صورة بصرية", sub: "blur / zoom / memory / ..." },
    { id: "bulk-json", icon: "📦", label: "استيراد JSON جماعي", sub: "فحص وتوزيع بضغطة زر" }
  ]);

  const CHARADES_TYPES = Object.freeze([
    "فيلم عربي",
    "فيلم أجنبي",
    "مسلسل عربي",
    "مسلسل أجنبي",
    "شخصية مشهورة",
    "مثل شعبي",
    "أغنية",
    "مسرحية",
    "مهنة",
    "شيء يومي"
  ]);

  const VISUAL_SUBTYPES = Object.freeze([
    { id: "blur", label: "🌫️ تغبيش (blur)" },
    { id: "zoom", label: "🔎 تقريب (zoom)" },
    { id: "memory", label: "🧠 اختبار الذاكرة (memory)" },
    { id: "multi-image", label: "🔗 اربط الصور (multi-image)" },
    { id: "spot-diff", label: "👀 أوجد الفروقات — صورتان (spot-diff)" },
    { id: "differences", label: "🔍 أوجد الفروقات — صورة واحدة (differences)" }
  ]);

  const ZOOM_ORIGINS = Object.freeze([
    { value: "top right", label: "↗" },
    { value: "top center", label: "↑" },
    { value: "top left", label: "↖" },
    { value: "center right", label: "→" },
    { value: "center", label: "•" },
    { value: "center left", label: "←" },
    { value: "bottom right", label: "↘" },
    { value: "bottom center", label: "↓" },
    { value: "bottom left", label: "↙" }
  ]);

  const ICON_PRESETS = Object.freeze([
    "🎯", "🕵️", "⚽", "🎬", "🎭", "🌍", "🕌", "🇯🇴", "🔬", "🧩", "👁️", "🎵", "📚", "🏆", "🔥", "✨", "🚗", "☕", "🎮", "🧠"
  ]);

  const COLOR_PRESETS = Object.freeze([
    "#06b6d4", "#16a34a", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#6366f1", "#14b8a6", "#f97316", "#38bdf8"
  ]);

  /* =========================================================
     أدوات مساعدة نقية (Helpers)
     ========================================================= */
  function isAdmin() {
    return Boolean(
      window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
    );
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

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

  function countArabicWords(text) {
    const cleaned = String(text || "")
      .replace(/[«»"'()\[\]{}؟?!.,،؛:|—–\-_\/\\]+/g, " ")
      .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  function formatArabicWordCount(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n <= 0) return "0 كلمات";
    if (n === 1) return "كلمة واحدة";
    if (n === 2) return "كلمتان";
    if (n <= 10) return `${n} كلمات`;
    return `${n} كلمة`;
  }

  function buildCharadesQuestionText(subType, answerText) {
    const cleanType = String(subType || "فيلم").trim() || "فيلم";
    const count = countArabicWords(answerText);
    const wordLabel = formatArabicWordCount(count);
    return `🎭 من غير كلام — ${cleanType} (${wordLabel}) | مثّل العنوان بالإشارة فقط دون كلام أو حروف.`;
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

  function slugifyId(raw, prefix = "cat") {
    const ascii = String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 38);
    if (ascii && ascii.length >= 2) return ascii;
    return `${prefix}-${Date.now().toString(36)}`;
  }

  function sanitizeKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .slice(0, 120);
  }

  function showToast(msg, kind = "info") {
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
      window.SeenJeemHostBridge.showToast(msg, kind);
    }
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
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
    }
    return "";
  }

  function normalizeKnownGroupId(rawVal) {
    const raw = String(rawVal || "").trim();
    if (!raw) return "";
    const lower = raw.toLowerCase();
    if (PLATFORM_GROUP_MAP.has(lower)) return lower;
    if (GROUP_ALIASES[lower]) return GROUP_ALIASES[lower];
    const dashed = lower.replace(/[_\s]+/g, "-");
    if (PLATFORM_GROUP_MAP.has(dashed)) return dashed;
    const normAr = normalizeArabic(raw);
    for (let i = 0; i < PLATFORM_GROUPS.length; i++) {
      if (normalizeArabic(PLATFORM_GROUPS[i].label) === normAr) {
        return PLATFORM_GROUPS[i].id;
      }
    }
    return "";
  }

  function resolveGroupIdForCategory(cat) {
    if (!cat || typeof cat !== "object") return FALLBACK_GROUP_ID;

    const isArab = isArabCountryCategory(cat);
    const adminOv = typeof cat._adminGroupOverride === "string" ? cat._adminGroupOverride.trim() : "";

    // 1) إذا نقل الأدمن الفئة صراحةً إلى مجموعة معروفة
    if (adminOv) {
      const mappedOv = normalizeKnownGroupId(adminOv);
      if (mappedOv) {
        // فئات الدول العربية الـ 22 التي تحمل groupId قديم "jordan-arab" تبقى في «الدول العربية» لسهولة الوصول
        if (isArab && mappedOv === "jordan-arab") return "arab-countries";
        return mappedOv;
      }
      return FALLBACK_GROUP_ID;
    }

    // 2) قراءة موحّدة لحقل المجموعة سواء كان اسمه group أو groupId أو mainCategory
    const rawExplicit = readRawGroupField(cat);

    // 3) فئات الدول العربية الـ 22 (jordan..comoros) تندرج تلقائياً في «الدول العربية» ما لم تُنقل صراحةً لمجموعة أخرى غير jordan-arab
    if (isArab) {
      const mappedExplicit = normalizeKnownGroupId(rawExplicit);
      if (!mappedExplicit || mappedExplicit === "jordan-arab" || mappedExplicit === "arab-countries") {
        return "arab-countries";
      }
      return mappedExplicit;
    }

    // 4) مطابقة مباشرة للمجموعات الـ 12 الأساسية والمجموعات التفصيلية
    if (rawExplicit) {
      const mapped = normalizeKnownGroupId(rawExplicit);
      if (mapped) return mapped;
      // حقل group موجود لكنه غير معروف في القائمة -> قاعدة الأمان «غير مصنّفة / أخرى» دون أي إخفاء
      return FALLBACK_GROUP_ID;
    }

    // 5) إذا كان حقل group/groupId فارغاً، نحاول التصنيف الذكي للفئات المدمجة المعروفة (مثل فئات questions.js المحلية)
    const bridge = window.SeenJeemHostBridge;
    if (bridge && typeof bridge.resolveCategoryGroup === "function") {
      const bridged = normalizeKnownGroupId(bridge.resolveCategoryGroup(cat));
      if (bridged && bridged !== "general-misc" && bridged !== "culture-geo") {
        return bridged;
      }
      // السماح لـ culture-geo فقط إذا كان المعرّف/الاسم فعلاً من الفئات الثقافية/الجغرافية المعروفة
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
      if (mappedInfo && mappedInfo !== "general-misc") {
        return mappedInfo;
      }
    }

    // 6) قاعدة الأمان (Fallback): لا تُخفَ أي فئة صمتاً أبداً
    return FALLBACK_GROUP_ID;
  }

  function resolveCategoryCover(cat) {
    if (!cat) return DEFAULT_COVER;
    if (cat.coverPhoto && String(cat.coverPhoto).trim()) return String(cat.coverPhoto).trim();
    if (cat.coverImage && String(cat.coverImage).trim()) return String(cat.coverImage).trim();
    if (cat.image && String(cat.image).trim()) return String(cat.image).trim();
    if (
      window.SeenJeemCategoryBrowser &&
      typeof window.SeenJeemCategoryBrowser.getCategoryCoverSources === "function"
    ) {
      const srcs = window.SeenJeemCategoryBrowser.getCategoryCoverSources(cat);
      if (Array.isArray(srcs) && srcs.length > 0) return srcs[0];
    }
    return DEFAULT_COVER;
  }

  function dataUrlByteLength(dataUrl) {
    const idx = String(dataUrl || "").indexOf(",");
    if (idx < 0) return 0;
    return Math.floor(((dataUrl.length - idx - 1) * 3) / 4);
  }

  /**
   * ضغط صورة مرفوعة إلى WebP (غلاف 600×400 أو صورة سؤال حتى 1024px)
   * ويرفعها تلقائياً إلى Cloudinary إن كان مفعّلاً، وإلا يُعيد DataURL مضغوطاً جاهزاً للحفظ.
   */
  async function compressAndUploadImage(file, { mode = "question", categoryId = "general" } = {}) {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      throw new Error("يرجى اختيار ملف صورة صالح (PNG / JPG / WebP).");
    }

    // 1) إذا كان Cloudinary مفعّلاً نرفع عبر AlMaidanMediaLibrary
    const mediaLib = window.AlMaidanMediaLibrary;
    if (
      mediaLib &&
      typeof mediaLib.isCloudinaryConfigured === "function" &&
      mediaLib.isCloudinaryConfigured() &&
      typeof mediaLib.uploadMedia === "function"
    ) {
      try {
        const res = await mediaLib.uploadMedia({
          file,
          title: file.name || `${mode}_${Date.now()}`,
          categoryId: categoryId || "studio",
          tags: [mode, "admin-studio"]
        });
        if (res && res.item && res.item.url) {
          return { url: res.item.url, via: "cloudinary" };
        }
      } catch (_cloudErr) {
        // fallback للضغط المحلي WebP
      }
    }

    // 2) ضغط محلي ذكي عبر Canvas إلى WebP ضمن الحجم المسموح
    const maxBytes = mode === "cover" ? MAX_COVER_BYTES : MAX_Q_IMAGE_BYTES;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("تعذّر قراءة ملف الصورة."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("تعذّر معالجة الصورة المختارة."));
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("Canvas غير مدعوم في هذا المتصفح."));
              return;
            }
            const srcW = img.naturalWidth || img.width || 600;
            const srcH = img.naturalHeight || img.height || 400;
            if (mode === "cover") {
              const targetW = 600;
              const targetH = 400;
              canvas.width = targetW;
              canvas.height = targetH;
              const srcRatio = srcW / srcH;
              const dstRatio = targetW / targetH;
              let sx = 0, sy = 0, sw = srcW, sh = srcH;
              if (srcRatio > dstRatio) {
                sw = Math.round(srcH * dstRatio);
                sx = Math.round((srcW - sw) / 2);
              } else {
                sh = Math.round(srcW / dstRatio);
                sy = Math.round((srcH - sh) / 2);
              }
              ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
            } else {
              const maxDim = 960;
              const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
              canvas.width = Math.max(1, Math.round(srcW * scale));
              canvas.height = Math.max(1, Math.round(srcH * scale));
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            }

            let quality = 0.82;
            let out = canvas.toDataURL("image/webp", quality);
            while (dataUrlByteLength(out) > maxBytes && quality > 0.32) {
              quality = Math.max(0.3, quality - 0.1);
              out = canvas.toDataURL("image/webp", quality);
            }
            resolve(out);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    return { url: dataUrl, via: "compressed-webp" };
  }

  function detectBestTemplateForCategory(cat) {
    if (!cat) return "standard";
    const cid = String(cat.id || "").toLowerCase();
    const group = resolveGroupIdForCategory(cat);
    const qs = Array.isArray(cat.questions) ? cat.questions : [];
    if (
      String(cat.visualType || "").toLowerCase() === "who-am-i" ||
      cid.includes("who-am-i") ||
      qs.some((q) => q && String(q.visualType || "").toLowerCase() === "who-am-i") ||
      (qs.length >= 3 && qs.every((q) => q && Number(q.points) === 600))
    ) {
      return "who-am-i";
    }
    if (cid.startsWith("mgk-") || group === "charades") return "charades";
    if (
      String(cat.visualType || "").toLowerCase() === "video" ||
      (qs.length > 0 && qs.filter((q) => q && q.visualType === "video").length >= Math.ceil(qs.length * 0.4))
    ) {
      return "video";
    }
    const visualSet = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"]);
    if (
      group === "visual" ||
      visualSet.has(String(cat.visualType || "").toLowerCase()) ||
      (qs.length > 0 && qs.filter((q) => q && visualSet.has(String(q.visualType || "").toLowerCase())).length >= Math.ceil(qs.length * 0.4))
    ) {
      return "visual";
    }
    return "standard";
  }

  function detectTemplateForQuestion(q, cat) {
    if (!q) return detectBestTemplateForCategory(cat);
    const vt = String(q.visualType || "normal").trim().toLowerCase();
    if (vt === "who-am-i") return "who-am-i";
    if (vt === "video") return "video";
    if (["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"].includes(vt)) return "visual";
    if (cat && (String(cat.id || "").toLowerCase().startsWith("mgk-") || resolveGroupIdForCategory(cat) === "charades")) {
      return "charades";
    }
    return "standard";
  }

  function computeCategoryHealth(cat) {
    const qs = Array.isArray(cat && cat.questions) ? cat.questions : [];
    const active = qs.filter((q) => q && !q.disabled);
    let p200 = 0, p400 = 0, p600 = 0, imgCount = 0, vidCount = 0, whoAmICount = 0;
    const imgTypes = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);
    active.forEach((q) => {
      const pts = Number(q.points);
      if (pts === 200) p200++;
      else if (pts === 400) p400++;
      else if (pts === 600) p600++;
      const vt = String(q.visualType || "normal").toLowerCase();
      if (vt === "who-am-i") whoAmICount++;
      if (vt === "video" || q.videoId || q.videoUrl) vidCount++;
      if (q.questionImage || q.answerImage || (Array.isArray(q.images) && q.images.length > 0) || imgTypes.has(vt)) {
        imgCount++;
      }
    });
    const isWhoAmI =
      String(cat && cat.visualType || "").toLowerCase() === "who-am-i" ||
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
      whoAmICount,
      isWhoAmI
    };
  }

  /* =========================================================
     بناء نموذج البنك الكامل داخل الاستوديو (Single Source of Truth)
     يدمج نفس المصادر الكاملة التي تقرأ منها اللعبة + جميع تعديلات وفئات Firebase
     مع ضمان عدم حذف أو تجاهل أي فئة أو سؤال بسبب غياب حقول اختيارية
     ========================================================= */
  function buildStudioCatalog() {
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

    // مصدر احتياطي مباشر في حال فُتح الاستوديو قبل اكتمال الجسر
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
    const baseQIds = new Set();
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
        if (qid) baseQIds.add(qid);
      });
      catList.push({
        ...cat,
        id: cid,
        _isBaseCategory: Boolean(isBaseFlag)
      });
    };

    // 1) البنك الرسمي المدمج بالكامل (Google Sheets + questions.js + extra-questions.js + 22 Arab Countries أو النسخة المحلية)
    (Array.isArray(rawOfficial) ? rawOfficial : []).forEach((cat) => pushBaseCategory(cat, true));

    // 2) مطابقة شاملة مع state.allCategories في اللعبة لضمان عدم سقوط أي فئة ظاهرة في اللعبة (باستثناء حزم اللاعب الخاصة فقط)
    (Array.isArray(gameAllCats) ? gameAllCats : []).forEach((cat) => {
      if (!cat || typeof cat !== "object") return;
      if (cat.isUserCustom === true && cat.source === "custom-pack") return;
      pushBaseCategory(cat, true);
    });

    // 3) المصادر الاحتياطية المباشرة إن لزم
    fallbackLocalCats.forEach((cat) => pushBaseCategory(cat, true));

    // 4) إضافة الفئات الجديدة الموجودة في Firebase admin/categoryOverrides (يدعم group و groupId)
    Object.keys(catOvMap).forEach((k) => {
      const ov = catOvMap[k];
      if (!ov || typeof ov !== "object") return;
      const ovMode = String(ov.gameMode || "").trim().toLowerCase();
      if (ovMode && ovMode !== "jeopardy" && ovMode !== "blitz") return;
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
        coverPhoto: String(ov.coverPhoto || "").trim(),
        visualType: ov.visualType || "",
        sortOrder: ov.sortOrder,
        isActive: ov.isActive !== false,
        archived: ov.archived === true,
        _isBaseCategory: false,
        questions: []
      });
    });

    // 5) إضافة أي فئة مذكورة في per-question overrides (admin/questionOverrides/{qId}) لم تكن في البنك الأساسي أو categoryOverrides
    perQByTargetCat.forEach((_list, cid) => {
      if (!cid || seenCatIds.has(cid)) return;
      const cOv =
        platform && typeof platform.getAdminCategoryOverride === "function"
          ? platform.getAdminCategoryOverride(cid)
          : null;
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
        coverPhoto: (cOv && typeof cOv.coverPhoto === "string") ? cOv.coverPhoto.trim() : "",
        visualType: (cOv && typeof cOv.visualType === "string") ? cOv.visualType.trim() : "",
        sortOrder: cOv ? cOv.sortOrder : undefined,
        isActive: cOv ? cOv.isActive !== false : true,
        archived: cOv ? cOv.archived === true : false,
        _isBaseCategory: false,
        questions: []
      });
    });

    // 6) إضافة أي فئة موجودة كـ Category-Bucket قديم في admin/questionOverrides/{catId} (added/edited)
    Object.keys(rawQOvMap).forEach((k) => {
      const bucket = rawQOvMap[k];
      if (!bucket || typeof bucket !== "object") return;
      if (bucket._overrideType === "question") return;
      const hasBucketData = Array.isArray(bucket.added) && bucket.added.length > 0;
      if (!hasBucketData) return;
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
      const rawGroupBeforeResolve = cOvGroup || readRawGroupField(rawCat) || (rawCat._rawBankGroup || "");
      const resolvedGroup = resolveGroupIdForCategory({
        ...rawCat,
        _adminGroupOverride: cOvGroup || undefined
      });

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
            : (typeof rawCat.visualType === "string" ? rawCat.visualType.trim().toLowerCase() : ""),
        sortOrder:
          (cOv && cOv.sortOrder !== undefined && cOv.sortOrder !== null && Number.isFinite(Number(cOv.sortOrder)))
            ? Number(cOv.sortOrder)
            : rawCat.sortOrder,
        isActive: cOv ? cOv.isActive !== false : rawCat.isActive !== false,
        archived: cOv ? cOv.archived === true : rawCat.archived === true,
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
          if (targetCid && targetCid !== cid && allKnownCatIds.has(targetCid)) {
            return; // نُقل إلى فئة أخرى
          }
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
          _isBaseQuestion: baseQIds.has(qid),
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
      baseQIds,
      sourceMeta: {
        rawOfficialCount: Array.isArray(rawOfficial) ? rawOfficial.length : 0,
        gameAllCount: Array.isArray(gameAllCats) ? gameAllCats.length : 0,
        firebaseCatOverridesCount: Object.keys(catOvMap).length,
        firebasePerQOverridesCount: perQMap.size
      }
    };
  }

  /* =========================================================
     فئة الاستوديو الرئيسية (AdminQuestionStudioController)
     ========================================================= */
  class AdminQuestionStudioController {
    constructor() {
      this._open = false;
      this._el = null;
      this._catalog = [];
      this._baseCatIds = new Set();
      this._baseQIds = new Set();
      this._sourceMeta = null;
      this._platformSubscribed = false;

      // حالة الشريط الجانبي والتنقل على الموبايل (Master-Detail < 1024px)
      this._catSearch = "";
      this._catStatusFilter = "all"; // all | published | draft | archived
      this._catGroupFilter = "all"; // all | <groupId>
      this._collapsedGroups = new Set();
      this._selectedCatId = "";
      this._mobileView = "list"; // "list" | "detail"
      this._mobileMoreMenuOpen = false;

      // حالة مساحة العمل
      this._activeTab = "builder"; // builder | browser | bulk
      this._template = "standard";
      this._editingQuestionId = null;
      this._form = this._createEmptyForm("standard");
      this._forceIgnoreDupWarning = false;
      this._attachMediaOpen = false;
      this._visualCompareRaw = false;
      this._memoryTestTimer = null;
      this._memoryTestRemaining = 0;

      // حالة متصفح الأسئلة
      this._browserScope = "category"; // category | all
      this._browserSearch = "";
      this._browserPoints = "all";
      this._browserType = "all";
      this._browserStatus = "all";
      this._browserLimit = 50;

      // حالة الاستيراد الجماعي JSON
      this._bulkRawText = "";
      this._bulkAnalysis = null;
      this._bulkSkipDuplicates = true;
      this._bulkProgress = null;

      // نوافذ منبثقة داخلية
      this._catModal = null; // { mode: "create"|"edit", data: {...} }
      this._previewModal = null; // { q: {...}, cat: {...}, revealedClues: 0, showAnswer: false, compareRaw: false }
      this._moveQModal = null; // { q: {...}, fromCatId: "..." }
      this._parityModal = null; // تقرير فحص التطابق الشامل

      // شريط الحالة
      this._syncState = "idle"; // idle | saving | error
      this._banner = null; // { kind, text }
    }

    _createEmptyForm(template = "standard") {
      return {
        id: "",
        points: template === "who-am-i" ? 600 : 200,
        question: "",
        answer: "",
        hint: "",
        explanation: "",
        clues: ["", "", ""],
        cluePenalty: 150,
        charadesType: "فيلم عربي",
        charadesCustomType: "",
        questionImage: "",
        answerImage: "",
        images: ["", ""],
        visualSubtype: "blur",
        blurLevel: 12,
        zoomLevel: 3.5,
        zoomOrigin: "center",
        memorySeconds: 6,
        showPlus: true,
        differencesCount: 5,
        videoUrl: "",
        videoId: "",
        videoMode: "complete-scene",
        startTime: 0,
        endTime: 15,
        revealEndTime: 25,
        videoPreviewSegment: "question", // question | reveal
        disabled: false
      };
    }

    isOpen() {
      return this._open;
    }

    open(opts = {}) {
      if (!isAdmin()) {
        showToast("⛔ الوصول لاستوديو الأسئلة محصور بحساب الأدمن المعتمد فقط.", "error");
        return false;
      }
      this._ensureContainer();
      this._ensurePlatformSubscriptions();
      this._open = true;
      this._el.hidden = false;
      document.body.style.overflow = "hidden";
      this._reloadCatalog();

      if (opts && opts.categoryId && this._catalog.some((c) => c.id === opts.categoryId)) {
        this._selectCategory(opts.categoryId, { preserveTab: Boolean(opts.tab) });
        this._mobileView = "detail";
      } else {
        if (!this._selectedCatId || !this._catalog.some((c) => c.id === this._selectedCatId)) {
          const first = this._catalog[0];
          if (first) this._selectCategory(first.id, { preserveTab: Boolean(opts && opts.tab) });
        }
        this._mobileView = opts && opts.tab ? "detail" : "list";
      }

      if (opts && opts.tab) {
        this._activeTab = opts.tab;
      }

      this._mobileMoreMenuOpen = false;
      this._render();
      if (this._el) this._el.scrollTop = 0;
      return true;
    }

    close() {
      this._clearMemoryTestTimer();
      this._open = false;
      this._catModal = null;
      this._previewModal = null;
      this._moveQModal = null;
      this._parityModal = null;
      if (this._el) {
        this._el.hidden = true;
        this._el.innerHTML = "";
      }
      document.body.style.overflow = "";
    }

    _ensurePlatformSubscriptions() {
      if (this._platformSubscribed) return;
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.on !== "function") return;
      this._platformSubscribed = true;
      const handleRemoteChange = () => this.onBankUpdated();
      platform.on("liveOverrides", handleRemoteChange);
      platform.on("bankVersion", handleRemoteChange);
    }

    onBankUpdated() {
      const prevCount = this._catalog.length;
      this._reloadCatalog();
      if (!this._open || !this._el) return;
      if (!this._selectedCatId || !this._catalog.some((c) => c.id === this._selectedCatId)) {
        const first = this._catalog[0];
        if (first) this._selectCategory(first.id, { preserveTab: true });
      }
      // تجنّب إرباك المؤشّر أثناء الكتابة داخل حقل نصي، مع تحديث فوري إن تغيّر عدد الفئات أو لم يكن هناك تركيز على حقل
      const activeEl = document.activeElement;
      const isTypingInsideStudio =
        activeEl &&
        this._el.contains(activeEl) &&
        (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA");
      if (!isTypingInsideStudio || this._catalog.length !== prevCount) {
        this._render();
      }
    }

    _ensureContainer() {
      if (this._el && document.body.contains(this._el)) return;
      const el = document.createElement("div");
      el.id = "taaleelah-admin-studio-root";
      el.className = "aqs-overlay";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "استوديو إدارة وبناء الأسئلة الذكي");
      el.hidden = true;
      document.body.appendChild(el);
      this._el = el;
    }

    _reloadCatalog() {
      const built = buildStudioCatalog();
      this._catalog = built.categories;
      this._baseCatIds = built.baseCatIds;
      this._baseQIds = built.baseQIds;
      this._sourceMeta = built.sourceMeta || null;
    }

    _getSelectedCategory() {
      return this._catalog.find((c) => c.id === this._selectedCatId) || null;
    }

    _selectCategory(catId, { preserveTab = false } = {}) {
      this._selectedCatId = catId;
      this._editingQuestionId = null;
      this._forceIgnoreDupWarning = false;
      this._browserLimit = 50;
      const cat = this._getSelectedCategory();
      const autoTpl = detectBestTemplateForCategory(cat);
      this._template = autoTpl;
      this._form = this._createEmptyForm(autoTpl);
      this._attachMediaOpen = false;
      if (!preserveTab && this._activeTab === "bulk") {
        this._activeTab = "builder";
      }
    }

    _setBanner(kind, text) {
      this._banner = text ? { kind, text } : null;
    }

    _clearMemoryTestTimer() {
      if (this._memoryTestTimer) {
        clearInterval(this._memoryTestTimer);
        this._memoryTestTimer = null;
      }
      this._memoryTestRemaining = 0;
    }

    /* =========================================================
       بناء كائن السؤال النهائي من النموذج + المدقق الذكي (Smart Validator)
       ========================================================= */
    _buildQuestionFromForm(cat) {
      const f = this._form;
      const cid = cat ? cat.id : this._selectedCatId;
      const existingIds = new Set();
      this._catalog.forEach((c) => (c.questions || []).forEach((q) => q && q.id && existingIds.add(q.id)));

      const generateId = (pts) => {
        if (this._editingQuestionId) return this._editingQuestionId;
        if (f.id && String(f.id).trim()) return String(f.id).trim();
        const prefix = slugifyId(cid, "q").slice(0, 18);
        let n = 1;
        while (existingIds.has(`${prefix}-${pts}-${n}`)) n++;
        return `${prefix}-${pts}-${n}`;
      };

      const tpl = this._template;
      let points = [200, 400, 600].includes(Number(f.points)) ? Number(f.points) : 200;
      let visualType = "normal";
      let question = String(f.question || "").trim();
      const answer = String(f.answer || "").trim();
      const hint = String(f.hint || "").trim();
      const explanation = String(f.explanation || "").trim();

      if (tpl === "who-am-i") {
        points = 600;
        visualType = "who-am-i";
      } else if (tpl === "charades") {
        const subType = f.charadesType === "__custom__" ? f.charadesCustomType : f.charadesType;
        question = buildCharadesQuestionText(subType, answer);
        visualType = "normal";
      } else if (tpl === "video") {
        visualType = "video";
      } else if (tpl === "visual") {
        visualType = f.visualSubtype || "blur";
      } else {
        // standard: إن أرفق الأدمن فيديو يوتيوب على سؤال نصي يعمل بسلاسة كفيديو
        const ytId = extractYouTubeId(f.videoId || f.videoUrl);
        if (ytId) visualType = "video";
      }

      const qObj = {
        id: generateId(points),
        categoryId: cid,
        points,
        visualType,
        question,
        answer,
        hint,
        explanation,
        questionImage: String(f.questionImage || "").trim(),
        answerImage: String(f.answerImage || "").trim(),
        disabled: Boolean(f.disabled)
      };

      if (tpl === "who-am-i") {
        qObj.clues = (Array.isArray(f.clues) ? f.clues : []).map((s) => String(s || "").trim()).filter(Boolean);
        const pen = Number(f.cluePenalty);
        qObj.cluePenalty = Number.isFinite(pen) && pen > 0 ? Math.round(pen) : 150;
      }

      const ytId = extractYouTubeId(f.videoId || f.videoUrl);
      if (tpl === "video" || ytId) {
        if (ytId) {
          qObj.videoType = "youtube";
          qObj.videoId = ytId;
          qObj.videoUrl = String(f.videoUrl || `https://www.youtube.com/watch?v=${ytId}`).trim();
          qObj.videoMode = f.videoMode === "scene-question" ? "scene-question" : "complete-scene";
          const st = Number(f.startTime);
          const et = Number(f.endTime);
          const rt = Number(f.revealEndTime);
          if (Number.isFinite(st) && st >= 0) qObj.startTime = st;
          if (Number.isFinite(et) && et > 0) qObj.endTime = et;
          if (Number.isFinite(rt) && rt > 0) qObj.revealEndTime = rt;
        }
      }

      if (tpl === "visual") {
        if (visualType === "blur") {
          qObj.blurLevel = Math.max(4, Math.min(24, Number(f.blurLevel) || 12));
        } else if (visualType === "zoom") {
          qObj.zoomLevel = Math.max(1.5, Math.min(6, Number(f.zoomLevel) || 3.5));
          qObj.zoomOrigin = String(f.zoomOrigin || "center").trim();
        } else if (visualType === "memory") {
          qObj.memorySeconds = Math.max(3, Math.min(20, Number(f.memorySeconds) || 6));
        } else if (visualType === "multi-image") {
          qObj.images = (Array.isArray(f.images) ? f.images : []).map((s) => String(s || "").trim()).filter(Boolean);
          qObj.showPlus = Boolean(f.showPlus);
        } else if (visualType === "spot-diff") {
          qObj.images = (Array.isArray(f.images) ? f.images : []).map((s) => String(s || "").trim()).filter(Boolean);
          qObj.differencesCount = Math.max(1, Math.min(15, Number(f.differencesCount) || 5));
        } else if (visualType === "differences") {
          qObj.differencesCount = Math.max(1, Math.min(15, Number(f.differencesCount) || 5));
        }
      }

      return qObj;
    }

    _validateForm(cat) {
      const errors = [];
      const warnings = [];
      if (!cat) {
        errors.push("يرجى اختيار فئة فرعية أولاً من القائمة الجانبية.");
        return { ok: false, errors, warnings, qObj: null };
      }

      const qObj = this._buildQuestionFromForm(cat);
      const tpl = this._template;

      if (!qObj.answer) errors.push("حقل «الإجابة» مطلوب.");
      if (tpl !== "charades" && !qObj.question) errors.push("حقل «نص السؤال» مطلوب.");

      if (tpl === "who-am-i") {
        if (!Array.isArray(qObj.clues) || qObj.clues.length < 3) {
          errors.push("قالب «من أنا؟» يتطلب إدخال التلميحات الـ 3 الإضافية بالكامل.");
        }
        if (!qObj.cluePenalty || qObj.cluePenalty <= 0 || qObj.cluePenalty >= 600) {
          errors.push("قيمة خصم التلميح يجب أن تكون بين 1 و 599 نقطة (الافتراضي 150).");
        }
      }

      if (tpl === "video") {
        if (!qObj.videoId) {
          errors.push("يرجى لصق رابط يوتيوب صالح أو معرّف فيديو (11 حرفاً).");
        }
        if (qObj.endTime !== undefined && qObj.startTime !== undefined && qObj.endTime <= qObj.startTime) {
          errors.push("وقت النهاية (endTime) يجب أن يكون أكبر من وقت البداية (startTime).");
        }
        if (
          qObj.videoMode === "complete-scene" &&
          qObj.revealEndTime !== undefined &&
          qObj.endTime !== undefined &&
          qObj.revealEndTime <= qObj.endTime
        ) {
          warnings.push("يفضّل أن يكون وقت تكملة المشهد (revealEndTime) أكبر من endTime.");
        }
      }

      if (tpl === "visual") {
        if (qObj.visualType === "multi-image" || qObj.visualType === "spot-diff") {
          if (!Array.isArray(qObj.images) || qObj.images.length < 2) {
            errors.push("هذا النمط البصري يتطلب صورتين على الأقل.");
          }
        } else if (!qObj.questionImage) {
          errors.push("يرجى رفع صورة السؤال أو إدخال رابطها/مسارها.");
        }
      }

      // فحص التكرار الذكي داخل نفس الفئة (السؤال أو الإجابة)
      const normQ = normalizeArabic(qObj.question);
      const normA = normalizeArabic(qObj.answer);
      const existingQs = Array.isArray(cat.questions) ? cat.questions : [];
      for (let i = 0; i < existingQs.length; i++) {
        const ex = existingQs[i];
        if (!ex || ex.id === this._editingQuestionId) continue;
        if (tpl !== "charades" && normQ && normalizeArabic(ex.question) === normQ) {
          warnings.push(`⚠️ تكرار محتمل في نص السؤال داخل نفس الفئة (المعرّف: ${ex.id}).`);
          break;
        }
        if (normA && normalizeArabic(ex.answer) === normA) {
          warnings.push(`⚠️ الإجابة «${ex.answer}» موجودة مسبقاً داخل نفس الفئة في السؤال (${ex.id}).`);
          break;
        }
      }

      return { ok: errors.length === 0, errors, warnings, qObj };
    }

    /* =========================================================
       عمليات Firebase الفورية (حفظ / تعديل / نقل / تعطيل / حذف / تصدير)
       ========================================================= */
    async _saveQuestionNow() {
      if (!isAdmin()) return;
      const cat = this._getSelectedCategory();
      const val = this._validateForm(cat);
      if (!val.ok) {
        this._setBanner("error", val.errors[0]);
        this._render();
        return;
      }
      if (val.warnings.length > 0 && !this._forceIgnoreDupWarning) {
        this._setBanner("warning", `${val.warnings[0]} — فعّل خيار «تجاهل تحذير التكرار» إن أردت الحفظ رغم ذلك.`);
        this._render();
        return;
      }

      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.saveAdminPerQuestionOverride !== "function") {
        this._setBanner("error", "خدمة المزامنة (AlMaidanPlatform) غير جاهزة.");
        this._render();
        return;
      }

      this._syncState = "saving";
      this._render();
      try {
        const isEdit = Boolean(this._editingQuestionId);
        await platform.saveAdminPerQuestionOverride(val.qObj, {
          bumpVersion: true,
          action: isEdit ? "updated" : "added"
        });
        this._syncState = "idle";
        this._reloadCatalog();
        const savedId = val.qObj.id;
        this._editingQuestionId = null;
        this._forceIgnoreDupWarning = false;
        this._form = this._createEmptyForm(this._template);
        this._setBanner("success", isEdit ? `✅ تم تحديث السؤال (${savedId}) وحفظه فوراً في Firebase!` : `✅ تم إضافة السؤال (${savedId}) ونشره فوراً في Firebase!`);
        showToast(isEdit ? "✅ تم تحديث السؤال في Firebase" : "✅ تم إضافة السؤال ونشره فوراً", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل الحفظ في Firebase.");
      }
      this._render();
    }

    async _moveCategoryToGroup(catId, newGroupId) {
      if (!isAdmin() || !catId || !newGroupId) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat || cat.group === newGroupId) return;
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.saveAdminCategoryOverride(
          catId,
          {
            name: cat.name,
            description: cat.description,
            icon: cat.icon,
            color: cat.color,
            groupId: newGroupId,
            coverPhoto: cat.coverPhoto,
            isActive: cat.isActive,
            archived: cat.archived,
            visualType: cat.visualType,
            sortOrder: cat.sortOrder
          },
          { bumpVersion: true }
        );
        this._syncState = "idle";
        this._reloadCatalog();
        const gObj = PLATFORM_GROUPS.find((g) => g.id === newGroupId);
        this._setBanner("success", `✅ تم نقل فئة «${cat.name}» إلى مجموعة «${gObj ? gObj.label : newGroupId}» فوراً.`);
        showToast("✅ تم نقل الفئة وحفظ التعديل في Firebase", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل نقل الفئة.");
      }
      this._render();
    }

    async _reorderCategoryInGroup(catId, direction) {
      if (!isAdmin()) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat) return;
      const groupId = cat.group;
      const siblings = this._getOrderedCategoriesForGroup(groupId);
      const idx = siblings.findIndex((c) => c.id === catId);
      const swapIdx = idx + direction;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

      const reordered = siblings.slice();
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);

      const platform = window.AlMaidanPlatform;
      const now = Date.now();
      const categoryUpdates = {};
      reordered.forEach((c, orderIdx) => {
        const key = sanitizeKey(c.id);
        categoryUpdates[key] = {
          categoryId: c.id,
          gameMode: "jeopardy",
          name: c.name,
          description: c.description || "",
          icon: c.icon || "🎯",
          color: c.color || "#06b6d4",
          groupId: c.group,
          coverPhoto: c.coverPhoto || "",
          isActive: c.isActive !== false,
          ...(c.archived ? { archived: true } : {}),
          ...(c.visualType ? { visualType: c.visualType } : {}),
          ...(!c._isBaseCategory ? { _isNewCategory: true } : {}),
          sortOrder: (orderIdx + 1) * 10,
          updatedAt: now
        };
      });

      this._syncState = "saving";
      this._render();
      try {
        await platform.batchSaveAdminOverrides({ categoryUpdates, questionUpdates: {}, bumpVersion: true });
        this._syncState = "idle";
        this._reloadCatalog();
        this._setBanner("success", `✅ تم تحديث ترتيب الفئات داخل المجموعة فوراً.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل تحديث الترتيب.");
      }
      this._render();
    }

    async _saveCategoryModal() {
      if (!isAdmin() || !this._catModal) return;
      const d = this._catModal.data;
      const isCreate = this._catModal.mode === "create";
      const name = String(d.name || "").trim();
      if (!name) {
        this._setBanner("error", "يرجى إدخال اسم الفئة.");
        this._render();
        return;
      }
      const cid = isCreate ? slugifyId(d.id || name, "cat") : d.id;
      if (isCreate && this._catalog.some((c) => c.id === cid)) {
        this._setBanner("error", `المعرّف «${cid}» مستخدم مسبقاً، يرجى اختيار معرّف آخر.`);
        this._render();
        return;
      }

      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.saveAdminCategoryOverride(
          cid,
          {
            name,
            description: String(d.description || "").trim(),
            icon: String(d.icon || "🎯").trim(),
            color: String(d.color || "#06b6d4").trim(),
            groupId: String(d.groupId || "general-misc").trim(),
            coverPhoto: String(d.coverPhoto || "").trim(),
            visualType: String(d.visualType || "").trim(),
            isActive: d.isActive !== false,
            archived: d.archived === true,
            _isNewCategory: isCreate || !this._baseCatIds.has(cid),
            sortOrder: d.sortOrder
          },
          { bumpVersion: true }
        );
        this._syncState = "idle";
        this._catModal = null;
        this._reloadCatalog();
        this._selectCategory(cid, { preserveTab: true });
        this._mobileView = "detail";
        this._setBanner("success", isCreate ? `✅ تم إنشاء فئة «${name}» وحفظها في Firebase!` : `✅ تم تحديث بيانات فئة «${name}» فوراً!`);
        showToast(isCreate ? "✅ تم إنشاء الفئة الجديدة" : "✅ تم حفظ تعديلات الفئة", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل حفظ الفئة.");
      }
      this._render();
    }

    async _archiveOrDeleteCategory(catId, permanent = false) {
      if (!isAdmin()) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat) return;
      const isBase = this._baseCatIds.has(catId);
      if (permanent && isBase) {
        this._setBanner("warning", "الفئات الأساسية في الكود يمكن أرشفتها وإخفاؤها عن اللاعبين بدلاً من حذفها نهائياً.");
        this._render();
        return;
      }
      const msg = permanent
        ? `هل أنت متأكد من حذف الفئة التجريبية «${cat.name}» نهائياً من Firebase؟`
        : cat.archived
          ? `استعادة فئة «${cat.name}» وإتاحتها مجدداً؟`
          : `أرشفة وإخفاء فئة «${cat.name}» عن اللاعبين؟`;
      if (!window.confirm(msg)) return;

      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        if (permanent) {
          await platform.deleteAdminCategoryOverride(catId);
          this._catModal = null;
          this._reloadCatalog();
          if (this._selectedCatId === catId) {
            this._selectedCatId = this._catalog[0] ? this._catalog[0].id : "";
          }
          this._setBanner("success", `🗑️ تم حذف الفئة التجريبية «${cat.name}» بنجاح.`);
        } else {
          const nextArchived = !cat.archived;
          await platform.saveAdminCategoryOverride(
            catId,
            {
              name: cat.name,
              description: cat.description,
              icon: cat.icon,
              color: cat.color,
              groupId: cat.group,
              coverPhoto: cat.coverPhoto,
              visualType: cat.visualType,
              isActive: !nextArchived,
              archived: nextArchived,
              sortOrder: cat.sortOrder
            },
            { bumpVersion: true }
          );
          this._catModal = null;
          this._reloadCatalog();
          this._setBanner("success", nextArchived ? `📦 تمت أرشفة فئة «${cat.name}» وإخفاؤها عن اللاعبين.` : `✅ تمت استعادة فئة «${cat.name}» ونشرها.`);
        }
        this._syncState = "idle";
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشلت العملية.");
      }
      this._render();
    }

    async _toggleQuestionDisabled(q) {
      if (!isAdmin() || !q) return;
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        const updated = { ...q, disabled: !q.disabled };
        await platform.saveAdminPerQuestionOverride(updated, { bumpVersion: true, action: "updated" });
        this._syncState = "idle";
        this._reloadCatalog();
        this._setBanner("success", updated.disabled ? `⏸️ تم تعطيل السؤال (${q.id}) مؤقتاً عن اللاعبين.` : `▶️ تم تفعيل السؤال (${q.id}) مجدداً.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل تحديث حالة السؤال.");
      }
      this._render();
    }

    async _deleteQuestion(q) {
      if (!isAdmin() || !q) return;
      if (!window.confirm(`هل أنت متأكد من حذف السؤال (${q.id}) نهائياً؟\n\n"${String(q.question || "").slice(0, 90)}"`)) {
        return;
      }
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.deleteAdminPerQuestionOverride(q.id, {
          isBaseQuestion: this._baseQIds.has(q.id),
          categoryId: q.categoryId,
          bumpVersion: true
        });
        this._syncState = "idle";
        this._reloadCatalog();
        if (this._editingQuestionId === q.id) {
          this._editingQuestionId = null;
          this._form = this._createEmptyForm(this._template);
        }
        this._setBanner("success", `🗑️ تم حذف السؤال (${q.id}) وحفظ التغيير في Firebase.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل حذف السؤال.");
      }
      this._render();
    }

    async _confirmMoveQuestion(targetCatId) {
      if (!isAdmin() || !this._moveQModal || !targetCatId) return;
      const { q, fromCatId } = this._moveQModal;
      if (targetCatId === fromCatId) {
        this._moveQModal = null;
        this._render();
        return;
      }
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        const movedQ = { ...q, categoryId: targetCatId };
        await platform.saveAdminPerQuestionOverride(movedQ, { bumpVersion: true, action: "updated" });
        this._syncState = "idle";
        this._moveQModal = null;
        this._reloadCatalog();
        const targetCat = this._catalog.find((c) => c.id === targetCatId);
        this._setBanner("success", `📦 تم نقل السؤال (${q.id}) إلى فئة «${targetCat ? targetCat.name : targetCatId}» فوراً.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "فشل نقل السؤال.");
      }
      this._render();
    }

    _loadQuestionIntoEditor(q) {
      const cat = this._catalog.find((c) => c.id === q.categoryId) || this._getSelectedCategory();
      if (cat && cat.id !== this._selectedCatId) {
        this._selectedCatId = cat.id;
      }
      const tpl = detectTemplateForQuestion(q, cat);
      this._template = tpl;
      this._editingQuestionId = q.id;
      this._forceIgnoreDupWarning = false;
      const base = this._createEmptyForm(tpl);
      const cluesArr = Array.isArray(q.clues) ? q.clues.slice(0, 3) : [];
      while (cluesArr.length < 3) cluesArr.push("");

      let charadesType = "فيلم عربي";
      let charadesCustomType = "";
      if (tpl === "charades" && q.question) {
        const m = String(q.question).match(/[—–\-]\s*([^|(]+?)\s*\(/);
        if (m && m[1]) {
          const parsedType = m[1].trim();
          if (CHARADES_TYPES.includes(parsedType)) charadesType = parsedType;
          else {
            charadesType = "__custom__";
            charadesCustomType = parsedType;
          }
        }
      }

      this._form = {
        ...base,
        id: q.id || "",
        points: tpl === "who-am-i" ? 600 : ([200, 400, 600].includes(Number(q.points)) ? Number(q.points) : 200),
        question: q.question || "",
        answer: q.answer || "",
        hint: q.hint || "",
        explanation: q.explanation || "",
        clues: cluesArr,
        cluePenalty: Number(q.cluePenalty) > 0 ? Number(q.cluePenalty) : 150,
        charadesType,
        charadesCustomType,
        questionImage: q.questionImage || "",
        answerImage: q.answerImage || "",
        images: Array.isArray(q.images) && q.images.length >= 2 ? q.images.slice() : ["", ""],
        visualSubtype: ["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"].includes(q.visualType)
          ? q.visualType
          : "blur",
        blurLevel: Number(q.blurLevel) || 12,
        zoomLevel: Number(q.zoomLevel) || 3.5,
        zoomOrigin: q.zoomOrigin || "center",
        memorySeconds: Number(q.memorySeconds) || 6,
        showPlus: q.showPlus !== false,
        differencesCount: Number(q.differencesCount) || 5,
        videoUrl: q.videoUrl || (q.videoId ? `https://www.youtube.com/watch?v=${q.videoId}` : ""),
        videoId: extractYouTubeId(q.videoId || q.videoUrl),
        videoMode: q.videoMode === "scene-question" ? "scene-question" : "complete-scene",
        startTime: Number.isFinite(Number(q.startTime)) ? Number(q.startTime) : 0,
        endTime: Number.isFinite(Number(q.endTime)) ? Number(q.endTime) : 15,
        revealEndTime: Number.isFinite(Number(q.revealEndTime)) ? Number(q.revealEndTime) : 25,
        videoPreviewSegment: "question",
        disabled: Boolean(q.disabled)
      };
      this._attachMediaOpen = Boolean(q.questionImage || q.answerImage || q.videoId || q.videoUrl);
      this._activeTab = "builder";
      this._mobileView = "detail";
      this._setBanner("info", `✏️ وضع التعديل نشط للسؤال (${q.id})`);
      this._render();
      if (this._el) this._el.scrollTop = 0;
    }

    /* =========================================================
       الاستيراد الجماعي (Bulk JSON Analyzer & Batch Publisher)
       ========================================================= */
    _analyzeBulkJson() {
      const raw = String(this._bulkRawText || "").trim();
      if (!raw) {
        this._setBanner("error", "يرجى لصق نص JSON أولاً أو رفع ملف .json.");
        this._render();
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        this._setBanner("error", `❌ خطأ في بنية JSON: ${err.message}`);
        this._render();
        return;
      }

      const selectedCat = this._getSelectedCategory();
      let incomingCategories = [];

      if (Array.isArray(parsed)) {
        if (!selectedCat) {
          this._setBanner("error", "المصفوفة تحتوي على أسئلة فقط — يرجى تحديد فئة مستهدفة من القائمة الجانبية أولاً.");
          this._render();
          return;
        }
        incomingCategories = [{ id: selectedCat.id, name: selectedCat.name, questions: parsed }];
      } else if (parsed && Array.isArray(parsed.categories)) {
        incomingCategories = parsed.categories;
      } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.questions)) {
        incomingCategories = [parsed];
      } else {
        this._setBanner("error", "بنية JSON غير مدعومة. يجب أن تكون { categories: [...] } أو فئة واحدة { id, name, questions: [...] } أو مصفوفة أسئلة [...].");
        this._render();
        return;
      }

      // فهرسة البنك الحالي لكشف التكرارات بدقة
      const existingCatMap = new Map(this._catalog.map((c) => [c.id, c]));
      const existingQIdSet = new Set();
      const existingQNormByCat = new Map();

      this._catalog.forEach((c) => {
        const qSet = new Set();
        (c.questions || []).forEach((q) => {
          if (!q) return;
          if (q.id) existingQIdSet.add(String(q.id).trim());
          const nq = normalizeArabic(q.question);
          if (nq) qSet.add(nq);
        });
        existingQNormByCat.set(c.id, qSet);
      });

      const newCats = [];
      const existingCatTouches = new Set();
      const validQuestions = [];
      const duplicateQuestions = [];
      const invalidRows = [];
      const payloadSeenNorm = new Map();

      incomingCategories.forEach((inCat, cIdx) => {
        if (!inCat || typeof inCat !== "object") {
          invalidRows.push(`فئة #${cIdx + 1}: عنصر غير صالح.`);
          return;
        }
        const cid = String(inCat.id || (selectedCat && selectedCat.id) || slugifyId(inCat.name || `cat-${cIdx + 1}`)).trim();
        if (!cid) {
          invalidRows.push(`فئة #${cIdx + 1}: معرّف الفئة مفقود.`);
          return;
        }

        const isNewCat = !existingCatMap.has(cid);
        if (isNewCat) {
          newCats.push({
            id: cid,
            name: String(inCat.name || cid).trim(),
            icon: String(inCat.icon || "✨").trim(),
            color: String(inCat.color || "#06b6d4").trim(),
            description: String(inCat.description || "").trim(),
            groupId: String(inCat.group || inCat.groupId || inCat.mainCategory || "general-misc").trim().toLowerCase(),
            coverPhoto: String(inCat.coverPhoto || inCat.coverImage || inCat.image || "").trim(),
            visualType: String(inCat.visualType || "").trim().toLowerCase(),
            isActive: inCat.isActive !== false
          });
        } else {
          existingCatTouches.add(cid);
        }

        if (!payloadSeenNorm.has(cid)) payloadSeenNorm.set(cid, new Set());
        const existingNormSet = existingQNormByCat.get(cid) || new Set();
        const batchNormSet = payloadSeenNorm.get(cid);

        const qs = Array.isArray(inCat.questions) ? inCat.questions : [];
        qs.forEach((q, qIdx) => {
          if (!q || typeof q !== "object") {
            invalidRows.push(`[${cid}] سؤال #${qIdx + 1}: غير صالح.`);
            return;
          }
          const qText = String(q.question || "").trim();
          const aText = String(q.answer || "").trim();
          if (!qText || !aText) {
            invalidRows.push(`[${cid}] سؤال #${qIdx + 1}: نص السؤال أو الإجابة فارغ.`);
            return;
          }
          const vt = String(q.visualType || inCat.visualType || "normal").trim().toLowerCase() || "normal";
          const pts = vt === "who-am-i" ? 600 : ([200, 400, 600].includes(Number(q.points)) ? Number(q.points) : 200);
          const nq = normalizeArabic(qText);
          let qid = String(q.id || "").trim();
          const isDupById = Boolean(qid && existingQIdSet.has(qid));
          const isDupByText = Boolean(nq && (existingNormSet.has(nq) || batchNormSet.has(nq)));

          if (!qid) {
            const pfx = slugifyId(cid, "q").slice(0, 16);
            let seq = 1;
            while (existingQIdSet.has(`${pfx}-${pts}-${seq}`)) seq++;
            qid = `${pfx}-${pts}-${seq}`;
          }

          const cleanQ = {
            ...q,
            id: qid,
            categoryId: cid,
            points: pts,
            visualType: vt,
            question: qText,
            answer: aText,
            hint: String(q.hint || "").trim(),
            explanation: String(q.explanation || "").trim()
          };
          if (vt === "who-am-i") {
            cleanQ.clues = Array.isArray(q.clues) ? q.clues.map((s) => String(s || "").trim()).filter(Boolean) : [];
            cleanQ.cluePenalty = Number(q.cluePenalty) > 0 ? Math.round(Number(q.cluePenalty)) : 150;
          }
          if (vt === "video" || q.videoUrl || q.videoId) {
            const ytId = extractYouTubeId(q.videoId || q.videoUrl);
            if (ytId) {
              cleanQ.videoId = ytId;
              cleanQ.videoType = "youtube";
            }
          }

          if (isDupById || isDupByText) {
            duplicateQuestions.push({
              q: cleanQ,
              reason: isDupById ? `معرّف مكرر (${qid})` : "نص سؤال مكرر داخل نفس الفئة"
            });
          } else {
            existingQIdSet.add(qid);
            if (nq) batchNormSet.add(nq);
            validQuestions.push(cleanQ);
          }
        });
      });

      this._bulkAnalysis = {
        newCats,
        existingCatsCount: existingCatTouches.size,
        validQuestions,
        duplicateQuestions,
        invalidRows
      };
      this._setBanner(
        "info",
        `🔍 اكتمل الفحص: ${validQuestions.length} سؤال جديد جاهز، ${newCats.length} فئة جديدة، ${duplicateQuestions.length} مكرر، ${invalidRows.length} أخطاء.`
      );
      this._render();
    }

    async _executeBulkImport() {
      if (!isAdmin() || !this._bulkAnalysis) return;
      const a = this._bulkAnalysis;
      const toImportQs = this._bulkSkipDuplicates
        ? a.validQuestions
        : [...a.validQuestions, ...a.duplicateQuestions.map((d) => d.q)];

      if (a.newCats.length === 0 && toImportQs.length === 0) {
        this._setBanner("warning", "لا توجد عناصر صالحة للاستيراد.");
        this._render();
        return;
      }

      const platform = window.AlMaidanPlatform;
      const utils = window.AlMaidanPlatformUtils;
      const now = Date.now();
      const categoryUpdates = {};
      a.newCats.forEach((c) => {
        const key = sanitizeKey(c.id);
        categoryUpdates[key] = {
          categoryId: c.id,
          gameMode: "jeopardy",
          name: c.name.slice(0, 90),
          description: c.description.slice(0, 240),
          icon: c.icon.slice(0, 8),
          color: c.color.slice(0, 24),
          groupId: c.groupId.slice(0, 60),
          coverPhoto: c.coverPhoto,
          ...(c.visualType ? { visualType: c.visualType } : {}),
          isActive: c.isActive !== false,
          _isNewCategory: true,
          updatedAt: now
        };
      });

      const questionUpdates = {};
      toImportQs.forEach((q) => {
        const key = sanitizeKey(q.id);
        questionUpdates[key] =
          utils && typeof utils.buildFirebaseSafeQuestionPayload === "function"
            ? utils.buildFirebaseSafeQuestionPayload(q, q.categoryId, "added", now)
            : { ...q, _overrideType: "question", _action: "added", updatedAt: now };
      });

      this._syncState = "saving";
      this._bulkProgress = { percent: 5, label: "جاري رفع الدفعات إلى Firebase..." };
      this._render();
      try {
        await platform.batchSaveAdminOverrides({
          categoryUpdates,
          questionUpdates,
          bumpVersion: true,
          onProgress: (info) => {
            this._bulkProgress = { percent: info.percent || 50, label: info.label || "" };
            const bar = this._el && this._el.querySelector("#aqs-bulk-progress-fill");
            const lbl = this._el && this._el.querySelector("#aqs-bulk-progress-label");
            if (bar) bar.style.width = `${this._bulkProgress.percent}%`;
            if (lbl) lbl.textContent = this._bulkProgress.label;
          }
        });
        this._syncState = "idle";
        this._bulkProgress = null;
        this._bulkAnalysis = null;
        this._bulkRawText = "";
        this._reloadCatalog();
        this._setBanner("success", `🚀 تم استيراد وتوزيع ${toImportQs.length} سؤالاً و ${a.newCats.length} فئة جديدة وحفظها فوراً في Firebase!`);
        showToast(`🚀 تم استيراد ${toImportQs.length} سؤال بنجاح`, "success");
      } catch (err) {
        this._syncState = "error";
        this._bulkProgress = null;
        this._setBanner("error", err.message || "فشل الاستيراد الجماعي.");
      }
      this._render();
    }

    /* =========================================================
       تصدير ملف taaleelah-bank.json الموحّد (البنك الأساسي + كل التعديلات)
       ========================================================= */
    _exportUnifiedBankJson() {
      this._reloadCatalog();
      const cleanCategories = this._catalog
        .filter((c) => !c.archived)
        .map((cat) => {
          const outCat = {
            id: cat.id,
            name: cat.name,
            icon: cat.icon || "🎯",
            color: cat.color || "#06b6d4",
            description: cat.description || "",
            group: cat.group || "general-misc"
          };
          if (cat.coverPhoto) {
            outCat.coverPhoto = cat.coverPhoto;
            outCat.image = cat.coverPhoto;
          }
          if (cat.visualType) outCat.visualType = cat.visualType;
          if (cat.sortOrder !== undefined && Number.isFinite(Number(cat.sortOrder))) outCat.sortOrder = Number(cat.sortOrder);
          if (cat.isActive === false) outCat.isActive = false;

          outCat.questions = (cat.questions || []).map((q) => {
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
            if (q.endTime !== undefined && q.endTime !== null) outQ.endTime = Number(q.endTime);
            if (q.revealEndTime !== undefined && q.revealEndTime !== null) outQ.revealEndTime = Number(q.revealEndTime);
            if (q.audioUrl) outQ.audioUrl = q.audioUrl;
            if (q.audioStart !== undefined && q.audioStart !== null) outQ.audioStart = Number(q.audioStart);
            if (q.audioEnd !== undefined && q.audioEnd !== null) outQ.audioEnd = Number(q.audioEnd);
            return outQ;
          });
          return outCat;
        });

      const payload = {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        exportedBy: "Taaleelah Admin Question Studio",
        categoriesCount: cleanCategories.length,
        questionsCount: cleanCategories.reduce((sum, c) => sum + c.questions.length, 0),
        categories: cleanCategories
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "taaleelah-bank.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      this._setBanner("success", `💾 تم تصدير taaleelah-bank.json (${payload.categoriesCount} فئة • ${payload.questionsCount} سؤال).`);
      showToast("💾 تم تنزيل taaleelah-bank.json بنجاح", "success");
      this._render();
    }

    async _refreshFromFirebase() {
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.syncBankOverridesByVersion !== "function") return;
      this._syncState = "saving";
      this._render();
      try {
        await platform.syncBankOverridesByVersion({ source: "admin-studio-manual", force: true });
        this._syncState = "idle";
        this._reloadCatalog();
        this._setBanner("success", "🔄 تم سحب أحدث التعديلات من Firebase بنجاح.");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err.message || "تعذّر التحديث من Firebase.");
      }
      this._render();
    }

    /* =========================================================
       تصفية وترتيب الفئات والأسئلة للعرض + فحص التطابق الشامل
       ========================================================= */
    _getEffectiveGroupId(cat) {
      if (!cat || typeof cat !== "object") return FALLBACK_GROUP_ID;
      return PLATFORM_GROUP_MAP.has(cat.group) ? cat.group : FALLBACK_GROUP_ID;
    }

    _getOrderedCategoriesForGroup(groupId) {
      return this._catalog
        .filter((c) => this._getEffectiveGroupId(c) === groupId)
        .sort((a, b) => {
          const ao = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 999999;
          const bo = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 999999;
          if (ao !== bo) return ao - bo;
          if (groupId === "arab-countries") {
            const aa = ARAB_COUNTRY_ORDER_MAP.get(String(a.id || "").toLowerCase()) || 999;
            const ba = ARAB_COUNTRY_ORDER_MAP.get(String(b.id || "").toLowerCase()) || 999;
            if (aa !== ba) return aa - ba;
          }
          return String(a.name || "").localeCompare(String(b.name || ""), "ar");
        });
    }

    _passesStatusFilter(cat) {
      if (this._catStatusFilter === "published") return Boolean(cat.isActive && !cat.archived);
      if (this._catStatusFilter === "draft") return Boolean(!cat.isActive && !cat.archived);
      if (this._catStatusFilter === "archived") return Boolean(cat.archived);
      // وضع "الكل": يعرض جميع الفئات بدون أي إخفاء صامت
      return true;
    }

    runParityCheck({ openModal = false, logToConsole = true } = {}) {
      this._reloadCatalog();
      const bridge = window.SeenJeemHostBridge;
      const gameAllRaw =
        bridge && typeof bridge.getAllCategories === "function"
          ? bridge.getAllCategories()
          : [];
      const gameOfficial = (Array.isArray(gameAllRaw) ? gameAllRaw : []).filter(
        (c) => c && c.id && !(c.isUserCustom === true && c.source === "custom-pack")
      );
      const studioById = new Map(this._catalog.map((c) => [c.id, c]));

      const missingInStudio = [];
      gameOfficial.forEach((gc) => {
        if (!studioById.has(gc.id)) {
          missingInStudio.push({
            id: gc.id,
            name: gc.name || gc.id,
            group: readRawGroupField(gc) || "(none)",
            questionsCount: Array.isArray(gc.questions) ? gc.questions.length : 0
          });
        }
      });

      // التحقق من عدم وجود أي فئة في الكتالوج لا تقع ضمن مجموعة مرئية في الشريط الجانبي
      const hiddenInSidebar = [];
      this._catalog.forEach((cat) => {
        const effGroup = this._getEffectiveGroupId(cat);
        if (!PLATFORM_GROUP_MAP.has(effGroup)) {
          hiddenInSidebar.push({ id: cat.id, name: cat.name, group: cat.group });
        }
      });

      // فحص جميع الدول العربية الـ 22 وتأكد أنها ظاهرة وقابلة للتعديل حتى بدون hint/explanation
      const arabCountries = ARAB_COUNTRY_IDS.map((cid) => {
        const cat = studioById.get(cid) || null;
        const qs = cat && Array.isArray(cat.questions) ? cat.questions : [];
        const sampleQ = qs[0] || null;
        const editable = Boolean(
          cat &&
            typeof cat.id === "string" &&
            typeof cat.name === "string" &&
            PLATFORM_GROUP_MAP.has(this._getEffectiveGroupId(cat)) &&
            (!sampleQ || (typeof sampleQ.question === "string" && typeof sampleQ.answer === "string"))
        );
        return {
          id: cid,
          name: cat ? cat.name : cid,
          icon: cat ? cat.icon : "🏳️",
          present: Boolean(cat),
          group: cat ? this._getEffectiveGroupId(cat) : "",
          rawGroup: cat ? cat._rawGroup || "" : "",
          questionsCount: qs.length,
          withoutHintOrExp: qs.filter((q) => q && (!q.hint || !q.explanation)).length,
          editable
        };
      });

      const arabPresentCount = arabCountries.filter((a) => a.present).length;
      const arabEditableCount = arabCountries.filter((a) => a.editable).length;
      const arabTotalQuestions = arabCountries.reduce((s, a) => s + a.questionsCount, 0);
      const missingArabIds = arabCountries.filter((a) => !a.present).map((a) => a.id);

      // توزيع المجموعات
      const groupBreakdown = PLATFORM_GROUPS.map((grp) => {
        const cats = this._getOrderedCategoriesForGroup(grp.id);
        const qCount = cats.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
        return {
          id: grp.id,
          icon: grp.icon,
          label: grp.label,
          categoriesCount: cats.length,
          questionsCount: qCount,
          isCoreBankGroup: BANK_CORE_GROUP_IDS.includes(grp.id) || grp.id === "arab-countries",
          isFallback: Boolean(grp.isFallback)
        };
      });

      const studioTotalCategories = this._catalog.length;
      const studioTotalQuestions = this._catalog.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
      const gameTotalCategories = gameOfficial.length;
      const gameTotalQuestions = gameOfficial.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);

      const allPassed =
        missingInStudio.length === 0 &&
        hiddenInSidebar.length === 0 &&
        arabPresentCount === ARAB_COUNTRY_IDS.length &&
        arabEditableCount === ARAB_COUNTRY_IDS.length;

      const report = {
        checkedAt: new Date().toISOString(),
        allPassed,
        studioTotalCategories,
        studioTotalQuestions,
        gameTotalCategories,
        gameTotalQuestions,
        missingInStudio,
        hiddenInSidebar,
        arabPresentCount,
        arabEditableCount,
        arabTotalQuestions,
        missingArabIds,
        arabCountries,
        groupBreakdown,
        sourceMeta: this._sourceMeta
      };

      if (logToConsole && typeof console !== "undefined") {
        try {
          console.group(
            `%c🎛️ [Admin Studio] فحص التطابق الشامل — ${allPassed ? "✅ تطابق 100%" : "⚠️ توجد ملاحظات"}`,
            "color:#38bdf8;font-weight:bold;font-size:13px;"
          );
          console.log("إجمالي الاستوديو:", `${studioTotalCategories} فئة • ${studioTotalQuestions} سؤال`);
          console.log("إجمالي اللعبة الرسمية:", `${gameTotalCategories} فئة • ${gameTotalQuestions} سؤال`);
          console.log("فئات مفقودة من الاستوديو:", missingInStudio.length, missingInStudio);
          console.log("فئات مخفية صمتاً في الشريط الجانبي:", hiddenInSidebar.length, hiddenInSidebar);
          console.log(
            "الدول العربية الـ 22:",
            `${arabPresentCount}/22 ظاهرة • ${arabEditableCount}/22 قابلة للتعديل • ${arabTotalQuestions} سؤال`
          );
          if (typeof console.table === "function") {
            console.table(
              arabCountries.map((a) => ({
                id: a.id,
                name: a.name,
                present: a.present,
                group: a.group,
                questions: a.questionsCount,
                editable: a.editable
              }))
            );
            console.table(
              groupBreakdown
                .filter((g) => g.categoriesCount > 0 || g.isCoreBankGroup)
                .map((g) => ({
                  groupId: g.id,
                  label: g.label,
                  categories: g.categoriesCount,
                  questions: g.questionsCount
                }))
            );
          }
          console.groupEnd();
        } catch (_logErr) {}
      }

      if (openModal) {
        this._parityModal = report;
        this._setBanner(
          allPassed ? "success" : "warning",
          allPassed
            ? `✅ فحص التطابق ناجح 100%: ${studioTotalCategories} فئة (${studioTotalQuestions.toLocaleString("ar-EG")} سؤال) + جميع الدول العربية (${arabPresentCount}/22 — ${arabTotalQuestions.toLocaleString("ar-EG")} سؤال) ظاهرة وقابلة للتعديل.`
            : `⚠️ فحص التطابق رصد ملاحظات: مفقود ${missingInStudio.length} فئة | الدول العربية ${arabPresentCount}/22.`
        );
        this._render();
      }

      return report;
    }

    _getFilteredBrowserQuestions() {
      const normSearch = normalizeArabic(this._browserSearch);
      const rawSearchLower = String(this._browserSearch || "").trim().toLowerCase();
      const sourceCats =
        this._browserScope === "all"
          ? this._catalog
          : this._getSelectedCategory()
            ? [this._getSelectedCategory()]
            : [];

      const results = [];
      const imgTypes = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);

      sourceCats.forEach((cat) => {
        (cat.questions || []).forEach((q) => {
          if (!q) return;
          if (this._browserPoints !== "all" && Number(q.points) !== Number(this._browserPoints)) return;
          if (this._browserStatus === "active" && q.disabled) return;
          if (this._browserStatus === "disabled" && !q.disabled) return;

          const vt = String(q.visualType || "normal").toLowerCase();
          const hasVid = vt === "video" || Boolean(q.videoId || q.videoUrl);
          const hasImg = Boolean(q.questionImage || q.answerImage || (Array.isArray(q.images) && q.images.length > 0) || imgTypes.has(vt));
          const isCharades = String(cat.id || "").toLowerCase().startsWith("mgk-") || cat.group === "charades";

          if (this._browserType === "who-am-i" && vt !== "who-am-i") return;
          if (this._browserType === "video" && !hasVid) return;
          if (this._browserType === "image" && !hasImg) return;
          if (this._browserType === "charades" && !isCharades) return;
          if (this._browserType === "text" && (hasVid || hasImg || vt === "who-am-i")) return;

          if (normSearch || rawSearchLower) {
            const hayNorm = normalizeArabic(`${q.question || ""} ${q.answer || ""} ${q.hint || ""} ${cat.name || ""}`);
            const idMatch = String(q.id || "").toLowerCase().includes(rawSearchLower);
            if (!idMatch && (!normSearch || !hayNorm.includes(normSearch))) return;
          }
          results.push({ q, cat });
        });
      });
      return results;
    }

    /* =========================================================
       التصيير الكامل للواجهة (Render HTML)
       ========================================================= */
    _render() {
      if (!this._open || !this._el) return;
      if (!isAdmin()) {
        this.close();
        return;
      }

      const totalCats = this._catalog.length;
      const totalQs = this._catalog.reduce((s, c) => s + (c.questions ? c.questions.length : 0), 0);
      const arabCats = this._catalog.filter((c) => ARAB_COUNTRY_ID_SET.has(String(c.id || "").toLowerCase()));
      const arabPresentCount = arabCats.length;
      const arabTotalQs = arabCats.reduce((s, c) => s + (c.questions ? c.questions.length : 0), 0);
      const selectedCat = this._getSelectedCategory();

      const syncPillHtml =
        this._syncState === "saving"
          ? `<span class="aqs-sync-pill is-saving">⏳ جاري الحفظ في Firebase...</span>`
          : this._syncState === "error"
            ? `<span class="aqs-sync-pill is-error">⚠️ تعذّر الحفظ الأخير</span>`
            : `<span class="aqs-sync-pill">🟢 متصل بـ Firebase (حفظ فوري)</span>`;

      this._el.classList.toggle("aqs-mobile-list", this._mobileView !== "detail");
      this._el.classList.toggle("aqs-mobile-detail", this._mobileView === "detail");

      this._el.innerHTML = `
        <header class="aqs-topbar">
          <div class="aqs-topbar-row1">
            <div class="aqs-brand">
              <div class="aqs-brand-icon" aria-hidden="true">🎛️</div>
              <div class="aqs-brand-text">
                <h1 class="aqs-brand-title">استوديو الأسئلة الذكي</h1>
                <div class="aqs-brand-sub">
                  ${syncPillHtml}
                  <span class="aqs-stat-chip" title="إجمالي الفئات في البنك المدمج">📂 <strong>${totalCats.toLocaleString("ar-EG")}</strong> فئة</span>
                  <span class="aqs-stat-chip" title="إجمالي الأسئلة في البنك المدمج">❓ <strong>${totalQs.toLocaleString("ar-EG")}</strong> سؤال</span>
                  <span class="aqs-stat-chip${arabPresentCount === 22 ? " is-ok" : " is-warn"}" title="حالة فئات الدول العربية الـ 22 (${arabTotalQs} سؤال)">🗺️ الدول العربية: <strong>${arabPresentCount}/22</strong></span>
                </div>
              </div>
            </div>
            <button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs aqs-mobile-close-btn" data-aqs-action="close-studio" aria-label="إغلاق الاستوديو">✕ إغلاق</button>
          </div>
          <div class="aqs-topbar-actions">
            <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="new-category">➕ فئة جديدة</button>
            <button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="open-bulk">📦 استيراد JSON</button>
            <button type="button" class="aqs-btn aqs-desktop-only-btn" data-aqs-action="parity-check" title="التحقق من تطابق جميع فئات اللعبة والدول العربية الـ 22">🔍 فحص التطابق</button>
            <button type="button" class="aqs-btn aqs-btn-emerald aqs-desktop-only-btn" data-aqs-action="export-json">💾 تصدير taaleelah-bank.json</button>
            <button type="button" class="aqs-btn aqs-desktop-only-btn" data-aqs-action="refresh-fb" title="تحديث من Firebase">🔄 تحديث</button>
            <button type="button" class="aqs-btn aqs-btn-danger aqs-desktop-only-btn" data-aqs-action="close-studio">✕ إغلاق</button>
            <div class="aqs-mobile-more-wrap">
              <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-more-menu" aria-expanded="${this._mobileMoreMenuOpen ? "true" : "false"}">⋮ المزيد</button>
              ${
                this._mobileMoreMenuOpen
                  ? `<div class="aqs-mobile-more-menu" data-stop-prop="1">
                      <button type="button" class="aqs-more-item" data-aqs-action="parity-check">🔍 فحص التطابق الشامل</button>
                      <button type="button" class="aqs-more-item" data-aqs-action="export-json">💾 تصدير taaleelah-bank.json</button>
                      <button type="button" class="aqs-more-item" data-aqs-action="refresh-fb">🔄 تحديث البيانات من Firebase</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        </header>

        ${
          this._banner
            ? `<div class="aqs-banner is-${escapeHtml(this._banner.kind)}">
                <span>${escapeHtml(this._banner.text)}</span>
                <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="dismiss-banner">إخفاء</button>
              </div>`
            : ""
        }

        <div class="aqs-layout">
          ${this._renderSidebar()}
          ${this._renderMainWorkspace(selectedCat)}
        </div>

        ${this._catModal ? this._renderCategoryModal() : ""}
        ${this._previewModal ? this._renderLivePreviewModal() : ""}
        ${this._moveQModal ? this._renderMoveQuestionModal() : ""}
        ${this._parityModal ? this._renderParityModal() : ""}
      `;

      this._bindEvents();
    }

    _renderSidebar() {
      const normSearch = normalizeArabic(this._catSearch);
      const rawSearch = String(this._catSearch || "").trim().toLowerCase();

      // 1) حساب عدد الفئات في كل مجموعة حسب فلتر الحالة الحالي لشريط الفلترة السريعة
      const statusMatchedCats = this._catalog.filter((cat) => this._passesStatusFilter(cat));
      const groupCounts = new Map();
      PLATFORM_GROUPS.forEach((g) => groupCounts.set(g.id, 0));
      statusMatchedCats.forEach((cat) => {
        const effG = this._getEffectiveGroupId(cat);
        groupCounts.set(effG, (groupCounts.get(effG) || 0) + 1);
      });

      const publishedCount = this._catalog.filter((c) => c.isActive && !c.archived).length;
      const draftCount = this._catalog.filter((c) => !c.isActive && !c.archived).length;
      const archivedCount = this._catalog.filter((c) => c.archived).length;

      // شريط الفلترة السريعة حسب المجموعة الرئيسية (الكل، الدول العربية، الأردن والعالم العربي، كرة القدم، الألغاز، ...)
      const quickFilterGroups = PLATFORM_GROUPS.filter(
        (grp) => grp.alwaysShow || (groupCounts.get(grp.id) || 0) > 0 || this._catGroupFilter === grp.id
      );

      const groupFilterBarHtml = `
        <div class="aqs-group-filter-bar" role="region" aria-label="فلتر المجموعات الرئيسية">
          <button type="button" class="aqs-grp-chip${this._catGroupFilter === "all" ? " active" : ""}" data-group-filter="all">
            <span>✨ الكل</span>
            <span class="aqs-grp-chip-cnt">${statusMatchedCats.length}</span>
          </button>
          ${quickFilterGroups
            .map((grp) => {
              const cnt = groupCounts.get(grp.id) || 0;
              const activeCls = this._catGroupFilter === grp.id ? " active" : "";
              const fallbackCls = grp.isFallback ? " is-fallback" : "";
              return `
                <button type="button" class="aqs-grp-chip${activeCls}${fallbackCls}" data-group-filter="${grp.id}" title="${escapeHtml(grp.label)} (${grp.id})">
                  <span>${grp.icon} ${escapeHtml(grp.label)}</span>
                  <span class="aqs-grp-chip-cnt">${cnt}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      `;

      // 2) تصفية وبناء المجموعات للعرض — بدون أي slice أو limit ومع ضمان عدم إخفاء أي فئة صمتاً
      let totalVisibleCats = 0;
      const visibleGroupsToRender = PLATFORM_GROUPS.filter((grp) => {
        if (this._catGroupFilter !== "all") return grp.id === this._catGroupFilter;
        return grp.alwaysShow || (groupCounts.get(grp.id) || 0) > 0;
      });

      const renderedGroupIds = [];
      const groupsHtml = visibleGroupsToRender
        .map((grp) => {
          const cats = this._getOrderedCategoriesForGroup(grp.id).filter((cat) => {
            if (!this._passesStatusFilter(cat)) return false;
            if (normSearch || rawSearch) {
              const hay = normalizeArabic(
                `${cat.name || ""} ${cat.description || ""} ${grp.label || ""} ${cat._rawGroup || ""}`
              );
              const idHay = `${String(cat.id || "").toLowerCase()} ${grp.id} ${String(cat._rawGroup || "").toLowerCase()}`;
              if ((!normSearch || !hay.includes(normSearch)) && !idHay.includes(rawSearch)) return false;
            }
            return true;
          });

          if ((normSearch || this._catStatusFilter !== "all") && this._catGroupFilter === "all" && cats.length === 0) {
            return "";
          }
          totalVisibleCats += cats.length;
          renderedGroupIds.push(grp.id);
          const isCollapsed = !normSearch && this._catGroupFilter === "all" && this._collapsedGroups.has(grp.id);

          const cardsHtml = cats
            .map((cat, idx) => {
              const h = cat._health || computeCategoryHealth(cat);
              const totalActive = Math.max(1, h.active);
              const w200 = Math.round((h.p200 / totalActive) * 100);
              const w400 = Math.round((h.p400 / totalActive) * 100);
              const w600 = Math.round((h.p600 / totalActive) * 100);
              const isSelected = cat.id === this._selectedCatId;

              const statusBadge = cat.archived
                ? `<span class="aqs-badge aqs-badge-archived">مؤرشفة</span>`
                : !cat.isActive
                  ? `<span class="aqs-badge aqs-badge-draft">مسودة</span>`
                  : "";
              const whoAmIBadge = h.isWhoAmI ? `<span class="aqs-badge aqs-badge-whoami">🕵️ 600</span>` : "";

              const effGroupId = this._getEffectiveGroupId(cat);
              const groupOptions = PLATFORM_GROUPS.map(
                (g) => `<option value="${g.id}"${g.id === effGroupId ? " selected" : ""}>${g.icon} ${g.label}</option>`
              ).join("");

              return `
                <div class="aqs-cat-card${isSelected ? " selected" : ""}${!cat.isActive ? " is-draft" : ""}" data-select-cat="${escapeHtml(cat.id)}">
                  <div class="aqs-cat-top">
                    <img class="aqs-cat-thumb" src="${escapeHtml(cat.coverPhoto || DEFAULT_COVER)}" alt="" loading="lazy" onerror="this.src='${DEFAULT_COVER}'" />
                    <div class="aqs-cat-info">
                      <div class="aqs-cat-name-row">
                        <span>${escapeHtml(cat.icon || "🎯")}</span>
                        <span class="aqs-cat-name" title="${escapeHtml(cat.name)}">${escapeHtml(cat.name)}</span>
                        ${whoAmIBadge}
                        ${statusBadge}
                      </div>
                      <div class="aqs-health-meta">
                        <span><strong>${h.active}</strong> سؤال${h.disabled > 0 ? ` (${h.disabled} معطّل)` : ""}</span>
                        <span>${h.imgCount > 0 ? `🖼️${h.imgCount} ` : ""}${h.vidCount > 0 ? `🎬${h.vidCount}` : ""}</span>
                      </div>
                    </div>
                  </div>

                  <div class="aqs-health-bar-wrap" title="توزيع النقاط: 200 (${h.p200}) / 400 (${h.p400}) / 600 (${h.p600})">
                    <div class="aqs-health-track">
                      <div class="aqs-health-seg-200" style="width:${w200}%"></div>
                      <div class="aqs-health-seg-400" style="width:${w400}%"></div>
                      <div class="aqs-health-seg-600" style="width:${w600}%"></div>
                    </div>
                    <div class="aqs-health-meta">
                      <div class="aqs-health-tiers">
                        <span class="aqs-t200">200:${h.p200}</span>
                        <span class="aqs-t400">400:${h.p400}</span>
                        <span class="aqs-t600">600:${h.p600}</span>
                      </div>
                      <code class="aqs-cat-id-tag">${escapeHtml(cat.id)}</code>
                    </div>
                  </div>

                  <div class="aqs-cat-quick-actions" data-stop-prop="1">
                    <select class="aqs-cat-move-select" data-move-cat-group="${escapeHtml(cat.id)}" title="نقل الفئة لمجموعة رئيسية أخرى فوراً">
                      ${groupOptions}
                    </select>
                    <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-reorder-cat="${escapeHtml(cat.id)}" data-dir="-1" title="تحريك لأعلى" ${idx === 0 ? "disabled" : ""}>↑</button>
                    <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-reorder-cat="${escapeHtml(cat.id)}" data-dir="1" title="تحريك لأسفل" ${idx === cats.length - 1 ? "disabled" : ""}>↓</button>
                    <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-edit-cat="${escapeHtml(cat.id)}" title="تعديل بيانات وغلاف الفئة">⚙️</button>
                  </div>
                </div>
              `;
            })
            .join("");

          return `
            <div class="aqs-group-block${grp.isFallback ? " is-fallback-group" : ""}">
              <button type="button" class="aqs-group-header" data-toggle-group="${grp.id}">
                <span>${grp.icon} ${escapeHtml(grp.label)}</span>
                <span class="aqs-group-count">${cats.length} فئة ${isCollapsed ? "◀" : "▼"}</span>
              </button>
              ${isCollapsed ? "" : `<div class="aqs-group-items">${cardsHtml || `<div class="aqs-hint-note" style="padding:6px 8px;">لا توجد فئات هنا بعد</div>`}</div>`}
            </div>
          `;
        })
        .join("");

      const allCollapsed = renderedGroupIds.length > 0 && renderedGroupIds.every((id) => this._collapsedGroups.has(id));

      return `
        <aside class="aqs-sidebar">
          <div class="aqs-sidebar-head">
            <div class="aqs-sidebar-head-row">
              <strong style="font-size:0.88rem;">
                📂 مدير الفئات (${totalVisibleCats === this._catalog.length ? this._catalog.length : `${totalVisibleCats} / ${this._catalog.length}`})
              </strong>
              <div style="display:flex;gap:5px;align-items:center;">
                <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-all-groups" title="${allCollapsed ? "فتح كل المجموعات" : "طي كل المجموعات"}">${allCollapsed ? "📂 فتح الكل" : "📁 طي الكل"}</button>
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-aqs-action="new-category">+ فئة</button>
              </div>
            </div>
            <input type="search" id="aqs-cat-search-input" class="aqs-input" placeholder="🔍 ابحث باسم الفئة، المعرّف، أو المجموعة (مثال: saudi_arabia)..." value="${escapeHtml(this._catSearch)}" />
            <div class="aqs-filter-pills">
              <button type="button" class="aqs-pill${this._catStatusFilter === "all" ? " active" : ""}" data-cat-filter="all">الكل (${this._catalog.length})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "published" ? " active" : ""}" data-cat-filter="published">منشورة (${publishedCount})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "draft" ? " active" : ""}" data-cat-filter="draft">مسودات (${draftCount})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "archived" ? " active" : ""}" data-cat-filter="archived">أرشيف (${archivedCount})</button>
            </div>
            ${groupFilterBarHtml}
          </div>
          <div class="aqs-groups-scroll">
            ${groupsHtml || `<div class="aqs-hint-note" style="text-align:center;padding:24px;">لا توجد فئات مطابقة للبحث أو الفلتر الحالي.</div>`}
          </div>
        </aside>
      `;
    }

    _renderMainWorkspace(cat) {
      const h = cat ? cat._health || computeCategoryHealth(cat) : null;
      const grp = cat ? PLATFORM_GROUPS.find((g) => g.id === cat.group) : null;

      return `
        <main class="aqs-main">
          <div class="aqs-mobile-back-bar">
            <button type="button" class="aqs-btn aqs-btn-primary aqs-mobile-back-btn" data-aqs-action="mobile-back-list">
              ← تغيير الفئة / العودة للقائمة
            </button>
            ${
              cat
                ? `<button type="button" class="aqs-btn aqs-btn-xs" data-edit-cat="${escapeHtml(cat.id)}">⚙️ تعديل الفئة</button>`
                : ""
            }
          </div>
          ${
            cat
              ? `<section class="aqs-cat-hero">
                  <div class="aqs-cat-hero-info">
                    <img class="aqs-cat-hero-cover" src="${escapeHtml(cat.coverPhoto || DEFAULT_COVER)}" alt="" onerror="this.src='${DEFAULT_COVER}'" />
                    <div>
                      <h2 class="aqs-cat-hero-title">
                        <span>${escapeHtml(cat.icon || "🎯")}</span>
                        <span>${escapeHtml(cat.name)}</span>
                        <span class="aqs-badge ${cat.isActive ? "aqs-badge-pub" : "aqs-badge-draft"}">${cat.archived ? "مؤرشفة" : cat.isActive ? "منشورة للاعبين" : "مسودة مخفية"}</span>
                        ${h.isWhoAmI ? `<span class="aqs-badge aqs-badge-whoami">🕵️ فئة من أنا؟ (600)</span>` : ""}
                      </h2>
                      <div class="aqs-cat-hero-stats">
                        <span>📁 ${grp ? `${grp.icon} ${grp.label}` : cat.group}</span>
                        <span>• <code>${escapeHtml(cat.id)}</code></span>
                        <span>• <strong class="aqs-t200">200: ${h.p200}</strong> / <strong class="aqs-t400">400: ${h.p400}</strong> / <strong class="aqs-t600">600: ${h.p600}</strong></span>
                        <span>• 🖼️ صور: <strong>${h.imgCount}</strong> | 🎬 فيديو: <strong>${h.vidCount}</strong></span>
                      </div>
                    </div>
                  </div>
                  <div class="aqs-desktop-only-btn" style="display:flex;gap:7px;flex-wrap:wrap;">
                    <button type="button" class="aqs-btn aqs-btn-xs" data-edit-cat="${escapeHtml(cat.id)}">⚙️ تعديل الفئة والغلاف</button>
                  </div>
                </section>`
              : `<section class="aqs-cat-hero"><div>اختر فئة فرعية من القائمة الجانبية أو أنشئ فئة جديدة للبدء.</div></section>`
          }

          <nav class="aqs-workspace-tabs" role="tablist">
            <button type="button" class="aqs-tab-btn${this._activeTab === "builder" ? " active" : ""}" data-tab="builder">
              ${this._editingQuestionId ? `✏️ تعديل سؤال (${escapeHtml(this._editingQuestionId)})` : "➕ إضافة سؤال ذكي"}
            </button>
            <button type="button" class="aqs-tab-btn${this._activeTab === "browser" ? " active" : ""}" data-tab="browser">
              📋 متصفح وبحث الأسئلة ${cat ? `(${cat.questions.length})` : ""}
            </button>
            <button type="button" class="aqs-tab-btn${this._activeTab === "bulk" ? " active" : ""}" data-tab="bulk">
              📦 الاستيراد الجماعي (Bulk JSON)
            </button>
          </nav>

          <div class="aqs-workspace-body">
            ${
              this._activeTab === "builder"
                ? this._renderQuestionBuilder(cat)
                : this._activeTab === "browser"
                  ? this._renderQuestionBrowser(cat)
                  : this._renderBulkJsonTab(cat)
            }
          </div>
        </main>
      `;
    }

    _renderQuestionBuilder(cat) {
      if (!cat) {
        return `<div class="aqs-panel">يرجى اختيار فئة من القائمة الجانبية لإضافة أسئلة.</div>`;
      }

      const f = this._form;
      const tpl = this._template;
      const validation = this._validateForm(cat);

      const templateBarHtml = TEMPLATES.map(
        (t) => `
          <button type="button" class="aqs-tpl-card${tpl === t.id ? " active" : ""}" data-select-tpl="${t.id}">
            <span class="aqs-tpl-icon">${t.icon}</span>
            <span>
              ${escapeHtml(t.label)}
              <span class="aqs-tpl-sub">${escapeHtml(t.sub)}</span>
            </span>
          </button>
        `
      ).join("");

      if (tpl === "bulk-json") {
        return `
          <div class="aqs-template-bar">${templateBarHtml}</div>
          ${this._renderBulkJsonTab(cat)}
        `;
      }

      // صندوق المدقق الذكي (Smart Validator)
      let validatorHtml = "";
      if (validation.errors.length > 0 && (f.question || f.answer || this._editingQuestionId)) {
        validatorHtml = `<div class="aqs-validator-box is-error"><strong>⛔ المدقق الذكي — حقول ناقصة أو غير صالحة:</strong><br/>${validation.errors.map(escapeHtml).join("<br/>")}</div>`;
      } else if (validation.warnings.length > 0) {
        validatorHtml = `
          <div class="aqs-validator-box is-warn">
            <strong>⚠️ تنبيه المدقق الذكي:</strong><br/>
            ${validation.warnings.map(escapeHtml).join("<br/>")}
            <label style="display:flex;align-items:center;gap:6px;margin-top:6px;cursor:pointer;">
              <input type="checkbox" id="aqs-ignore-dup-chk"${this._forceIgnoreDupWarning ? " checked" : ""} />
              <span>تجاهل تحذير التكرار والمتابعة بالحفظ</span>
            </label>
          </div>
        `;
      } else if (validation.ok) {
        validatorHtml = `<div class="aqs-validator-box is-ok">✅ المدقق الذكي: جميع الحقول مكتملة ولا يوجد تكرار داخل فئة «${escapeHtml(cat.name)}».</div>`;
      }

      let specificFieldsHtml = "";
      if (tpl === "who-am-i") {
        const pen = Math.max(1, Number(f.cluePenalty) || 150);
        const s1 = Math.max(0, 600 - pen);
        const s2 = Math.max(0, 600 - pen * 2);
        const s3 = Math.max(0, 600 - pen * 3);
        specificFieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>🕵️ قالب «من أنا؟» — تحدي الـ 600 نقطة</span>
              <span class="aqs-badge aqs-badge-whoami">النقاط ثابتة: 600 نقطة</span>
            </div>
            <div class="aqs-whoami-flow">
              <span>مسار النقاط مع التلميحات:</span>
              <span>600 (الأساسي)</span>
              <span>←</span>
              <span>${s1} (تلميح 1)</span>
              <span>←</span>
              <span>${s2} (تلميح 2)</span>
              <span>←</span>
              <span>${s3} (تلميح 3)</span>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">قيمة الخصم لكل تلميح (cluePenalty)</label>
                <input type="number" class="aqs-input" data-form-field="cluePenalty" min="25" max="500" step="25" value="${escapeHtml(f.cluePenalty)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الإجابة الصحيحة (الشخصية / الشيء) *</label>
                <input type="text" class="aqs-input" data-form-field="answer" placeholder="مثال: ليونيل ميسي" value="${escapeHtml(f.answer)}" />
              </div>
            </div>
            <div class="aqs-field">
              <label class="aqs-label">السؤال الأساسي (التلميح الافتتاحي بقيمة 600 نقطة) *</label>
              <textarea class="aqs-textarea" data-form-field="question" placeholder="اكتب الوصف الأول الأصعب بقيمة 600 نقطة...">${escapeHtml(f.question)}</textarea>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field">
                <label class="aqs-label">تلميح 1 (-${pen} نقطة → ${s1}) *</label>
                <textarea class="aqs-textarea" data-clue-idx="0" placeholder="التلميح الأول...">${escapeHtml((f.clues && f.clues[0]) || "")}</textarea>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">تلميح 2 (-${pen} نقطة → ${s2}) *</label>
                <textarea class="aqs-textarea" data-clue-idx="1" placeholder="التلميح الثاني...">${escapeHtml((f.clues && f.clues[1]) || "")}</textarea>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">تلميح 3 (-${pen} نقطة → ${s3}) *</label>
                <textarea class="aqs-textarea" data-clue-idx="2" placeholder="التلميح الثالث الأسهل...">${escapeHtml((f.clues && f.clues[2]) || "")}</textarea>
              </div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">الشرح / معلومة إضافية (اختياري)</label>
              <input type="text" class="aqs-input" data-form-field="explanation" placeholder="معلومة مختصرة تظهر بعد كشف الإجابة..." value="${escapeHtml(f.explanation)}" />
            </div>
          </div>
          ${this._renderOptionalMediaSection(cat)}
        `;
      } else if (tpl === "charades") {
        const activeSub = f.charadesType === "__custom__" ? f.charadesCustomType : f.charadesType;
        const wordCount = countArabicWords(f.answer);
        const generatedQ = buildCharadesQuestionText(activeSub, f.answer);
        specificFieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>🎭 قالب «من غير كلام» (Charades)</span>
              <span class="aqs-badge aqs-badge-pub">عدد الكلمات تلقائي: ${formatArabicWordCount(wordCount)}</span>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">التصنيف الفرعي</label>
                <select class="aqs-select" data-form-field="charadesType">
                  ${CHARADES_TYPES.map((ct) => `<option value="${escapeHtml(ct)}"${f.charadesType === ct ? " selected" : ""}>${escapeHtml(ct)}</option>`).join("")}
                  <option value="__custom__"${f.charadesType === "__custom__" ? " selected" : ""}>✏️ تصنيف مخصص...</option>
                </select>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">النقاط</label>
                ${this._renderPointsButtons(f.points)}
              </div>
            </div>
            ${
              f.charadesType === "__custom__"
                ? `<div class="aqs-field">
                    <label class="aqs-label">اسم التصنيف المخصص</label>
                    <input type="text" class="aqs-input" data-form-field="charadesCustomType" placeholder="مثال: برنامج تلفزيوني" value="${escapeHtml(f.charadesCustomType)}" />
                  </div>`
                : ""
            }
            <div class="aqs-field">
              <label class="aqs-label">الإجابة المطلوب تمثيلها فقط * <span class="aqs-hint-note">(${wordCount} كلمة)</span></label>
              <input type="text" class="aqs-input" data-form-field="answer" placeholder="اكتب اسم الفيلم أو المسلسل أو المثل فقط..." value="${escapeHtml(f.answer)}" />
            </div>
            <div class="aqs-field">
              <label class="aqs-label">صياغة السؤال المولّدة تلقائياً (دون أي خطأ في عدّ الكلمات)</label>
              <div class="aqs-charades-generated" id="aqs-charades-preview">${escapeHtml(generatedQ)}</div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">فكرة التمثيل للممثّل (explanation — اختياري)</label>
              <input type="text" class="aqs-input" data-form-field="explanation" placeholder="تلميح سري يظهر للممثّل فقط عند الضغط المطوّل..." value="${escapeHtml(f.explanation)}" />
            </div>
          </div>
        `;
      } else if (tpl === "video") {
        const ytId = extractYouTubeId(f.videoId || f.videoUrl);
        const segStart = f.videoPreviewSegment === "reveal" ? Math.max(0, Number(f.endTime) || 0) : Math.max(0, Number(f.startTime) || 0);
        const segEnd = f.videoPreviewSegment === "reveal" ? Math.max(segStart + 1, Number(f.revealEndTime) || segStart + 10) : Math.max(segStart + 1, Number(f.endTime) || segStart + 15);
        const embedUrl = ytId
          ? `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?start=${Math.floor(segStart)}&end=${Math.floor(segEnd)}&rel=0&modestbranding=1`
          : "";

        specificFieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>🎬 قالب «مشاهد الأفلام والمسلسلات (فيديو يوتيوب)»</span>
              ${ytId ? `<span class="aqs-badge aqs-badge-pub">✅ videoId: ${escapeHtml(ytId)}</span>` : `<span class="aqs-badge aqs-badge-draft">بانتظار رابط يوتيوب</span>`}
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">رابط فيديو يوتيوب أو معرّفه (videoId) *</label>
                <input type="text" class="aqs-input" data-form-field="videoUrl" placeholder="https://www.youtube.com/watch?v=..." value="${escapeHtml(f.videoUrl || f.videoId)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">نمط المشهد</label>
                <select class="aqs-select" data-form-field="videoMode">
                  <option value="complete-scene"${f.videoMode === "complete-scene" ? " selected" : ""}>🎬 أكمل المشهد (مع تكملة بعد الإجابة)</option>
                  <option value="scene-question"${f.videoMode === "scene-question" ? " selected" : ""}>🎥 سؤال على المشهد</option>
                </select>
              </div>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field">
                <label class="aqs-label">بداية السؤال — startTime (ث)</label>
                <input type="number" class="aqs-input" data-form-field="startTime" min="0" value="${escapeHtml(f.startTime)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">توقف السؤال — endTime (ث)</label>
                <input type="number" class="aqs-input" data-form-field="endTime" min="1" value="${escapeHtml(f.endTime)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">نهاية التكملة — revealEndTime (ث)</label>
                <input type="number" class="aqs-input" data-form-field="revealEndTime" min="1" value="${escapeHtml(f.revealEndTime)}" />
              </div>
            </div>

            ${
              ytId
                ? `<div class="aqs-field">
                    <div class="aqs-label">
                      <span>مشغّل المعاينة الفوري لاختبار التوقيت قبل الحفظ</span>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="aqs-btn aqs-btn-xs${f.videoPreviewSegment === "question" ? " aqs-btn-primary" : ""}" data-video-seg="question">▶️ مقطع السؤال (${f.startTime}ث → ${f.endTime}ث)</button>
                        <button type="button" class="aqs-btn aqs-btn-xs${f.videoPreviewSegment === "reveal" ? " aqs-btn-gold" : ""}" data-video-seg="reveal">🎬 تكملة المشهد (${f.endTime}ث → ${f.revealEndTime}ث)</button>
                      </div>
                    </div>
                    <div class="aqs-media-preview-box">
                      <iframe class="aqs-video-iframe" src="${embedUrl}" allow="autoplay; encrypted-media" allowfullscreen title="معاينة فيديو يوتيوب"></iframe>
                    </div>
                  </div>`
                : ""
            }

            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">نص السؤال *</label>
                <textarea class="aqs-textarea" data-form-field="question" placeholder="ما الجملة التي قالها البطل بعد هذا المشهد؟">${escapeHtml(f.question)}</textarea>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الإجابة الصحيحة *</label>
                <textarea class="aqs-textarea" data-form-field="answer" placeholder="اكتب الإجابة الدقيقة...">${escapeHtml(f.answer)}</textarea>
              </div>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field">
                <label class="aqs-label">النقاط</label>
                ${this._renderPointsButtons(f.points)}
              </div>
              <div class="aqs-field">
                <label class="aqs-label">التلميح (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="hint" value="${escapeHtml(f.hint)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الشرح (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" />
              </div>
            </div>
          </div>
        `;
      } else if (tpl === "visual") {
        const sub = f.visualSubtype || "blur";
        const isMulti = sub === "multi-image" || sub === "spot-diff";
        const imgs = Array.isArray(f.images) && f.images.length >= 2 ? f.images : ["", ""];
        const previewStyle = this._visualCompareRaw
          ? ""
          : sub === "blur"
            ? `filter:blur(${Math.max(4, Math.min(24, Number(f.blurLevel) || 12))}px);`
            : sub === "zoom"
              ? `transform:scale(${Number(f.zoomLevel) || 3.5});transform-origin:${escapeHtml(f.zoomOrigin || "center")};`
              : "";

        specificFieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>👁️ قالب «الصور البصرية» مع معاينة حيّة</span>
              <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-visual-raw">
                ${this._visualCompareRaw ? "👁️ إظهار التأثير البصري" : "🔍 مقارنة بدون تأثير"}
              </button>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">نوع التأثير البصري</label>
                <select class="aqs-select" data-form-field="visualSubtype">
                  ${VISUAL_SUBTYPES.map((vs) => `<option value="${vs.id}"${sub === vs.id ? " selected" : ""}>${escapeHtml(vs.label)}</option>`).join("")}
                </select>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">النقاط</label>
                ${this._renderPointsButtons(f.points)}
              </div>
            </div>

            ${
              !isMulti
                ? `<div class="aqs-grid-2">
                    <div class="aqs-field">
                      <label class="aqs-label">صورة السؤال (رابط أو رفع مباشر) *</label>
                      <div style="display:flex;gap:6px;">
                        <input type="text" class="aqs-input" data-form-field="questionImage" placeholder="https://... أو images/..." value="${escapeHtml(f.questionImage)}" />
                        <label class="aqs-btn aqs-btn-primary" style="cursor:pointer;">
                          📤 رفع
                          <input type="file" accept="image/*" hidden data-upload-target="questionImage" />
                        </label>
                      </div>
                    </div>
                    <div class="aqs-field">
                      <label class="aqs-label">صورة الإجابة (اختياري)</label>
                      <div style="display:flex;gap:6px;">
                        <input type="text" class="aqs-input" data-form-field="answerImage" placeholder="تظهر عند كشف الإجابة..." value="${escapeHtml(f.answerImage)}" />
                        <label class="aqs-btn" style="cursor:pointer;">
                          📤 رفع
                          <input type="file" accept="image/*" hidden data-upload-target="answerImage" />
                        </label>
                      </div>
                    </div>
                  </div>`
                : `<div class="aqs-field">
                    <div class="aqs-label">
                      <span>الصور (${imgs.length} صور)</span>
                      <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="add-multi-img">+ إضافة صورة</button>
                    </div>
                    ${imgs
                      .map(
                        (u, idx) => `
                          <div style="display:flex;gap:6px;margin-bottom:6px;">
                            <input type="text" class="aqs-input" data-multi-img-idx="${idx}" placeholder="رابط أو مسار الصورة ${idx + 1}" value="${escapeHtml(u)}" />
                            <label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">
                              📤
                              <input type="file" accept="image/*" hidden data-upload-multi-idx="${idx}" />
                            </label>
                            ${imgs.length > 2 ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-del-multi-idx="${idx}">✕</button>` : ""}
                          </div>
                        `
                      )
                      .join("")}
                  </div>`
            }

            ${
              sub === "blur"
                ? `<div class="aqs-field">
                    <label class="aqs-label">شدة التغبيش (blurLevel): <strong>${f.blurLevel}px</strong></label>
                    <input type="range" min="4" max="24" step="1" value="${escapeHtml(f.blurLevel)}" data-form-field="blurLevel" />
                  </div>`
                : sub === "zoom"
                  ? `<div class="aqs-grid-2">
                      <div class="aqs-field">
                        <label class="aqs-label">نسبة التقريب (zoomLevel): <strong>${f.zoomLevel}×</strong></label>
                        <input type="range" min="1.5" max="6" step="0.2" value="${escapeHtml(f.zoomLevel)}" data-form-field="zoomLevel" />
                      </div>
                      <div class="aqs-field">
                        <label class="aqs-label">مركز التقريب (zoomOrigin): <code>${escapeHtml(f.zoomOrigin)}</code></label>
                        <div class="aqs-zoom-origin-grid">
                          ${ZOOM_ORIGINS.map((zo) => `<button type="button" class="aqs-origin-dot${f.zoomOrigin === zo.value ? " active" : ""}" data-zoom-origin="${zo.value}" title="${zo.value}">${zo.label}</button>`).join("")}
                        </div>
                      </div>
                    </div>`
                  : sub === "memory"
                    ? `<div class="aqs-grid-2">
                        <div class="aqs-field">
                          <label class="aqs-label">مدة عرض الصورة للذاكرة (memorySeconds): <strong>${f.memorySeconds} ثانية</strong></label>
                          <input type="range" min="3" max="15" step="1" value="${escapeHtml(f.memorySeconds)}" data-form-field="memorySeconds" />
                        </div>
                        <div class="aqs-field" style="justify-content:flex-end;">
                          <button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="test-memory-timer">
                            ${this._memoryTestRemaining > 0 ? `⏱️ متبقي ${this._memoryTestRemaining}ث...` : "⏱️ اختبار مؤقت الذاكرة الحي"}
                          </button>
                        </div>
                      </div>`
                    : sub === "multi-image"
                      ? `<label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer;font-size:0.85rem;font-weight:700;">
                          <input type="checkbox" data-form-checkbox="showPlus"${f.showPlus ? " checked" : ""} />
                          <span>إظهار علامة (+) بين الصور (ربط الصور)</span>
                        </label>`
                      : `<div class="aqs-field">
                          <label class="aqs-label">عدد الفروقات (differencesCount)</label>
                          <input type="number" class="aqs-input" min="1" max="15" data-form-field="differencesCount" value="${escapeHtml(f.differencesCount)}" />
                        </div>`
            }

            <div class="aqs-field">
              <label class="aqs-label">معاينة حيّة فورية للتأثير كما سيراه اللاعب</label>
              <div class="aqs-media-preview-box">
                ${
                  isMulti
                    ? `<div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:12px;">
                        ${imgs
                          .filter(Boolean)
                          .map(
                            (u, idx, arr) => `
                              <img src="${escapeHtml(u)}" alt="" style="width:155px;height:130px;object-fit:cover;border-radius:10px;border:1px solid rgba(56,189,248,0.35);" />
                              ${sub === "multi-image" && f.showPlus && idx < arr.length - 1 ? `<strong style="font-size:1.5rem;color:#38bdf8;">+</strong>` : ""}
                            `
                          )
                          .join("") || `<span class="aqs-hint-note">أضف رابطين لصورتين على الأقل لمعاينتهما هنا</span>`}
                      </div>`
                    : f.questionImage
                      ? this._memoryTestRemaining === -1
                        ? `<div style="padding:36px;text-align:center;color:#fcd34d;font-weight:800;">🧠 انتهى وقت المشاهدة — اختفت الصورة كما سيحدث للاعب!</div>`
                        : `<img src="${escapeHtml(f.questionImage)}" alt="معاينة التأثير" style="${previewStyle}" />`
                      : `<span class="aqs-hint-note">ارفع صورة أو أدخل رابطها أعلاه لمشاهدة المعاينة الحيّة فوراً</span>`
                }
              </div>
            </div>

            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">نص السؤال *</label>
                <textarea class="aqs-textarea" data-form-field="question" placeholder="من صاحب هذه الصورة / ما الرابط بين الصور؟">${escapeHtml(f.question)}</textarea>
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الإجابة الصحيحة *</label>
                <textarea class="aqs-textarea" data-form-field="answer" placeholder="اكتب الإجابة الصحيحة...">${escapeHtml(f.answer)}</textarea>
              </div>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field" style="margin-bottom:0;">
                <label class="aqs-label">التلميح (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="hint" value="${escapeHtml(f.hint)}" />
              </div>
              <div class="aqs-field" style="margin-bottom:0;">
                <label class="aqs-label">الشرح (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" />
              </div>
            </div>
          </div>
        `;
      } else {
        // Template 1: سؤال ثقافي قياسي + خيار إرفاق صورة أو فيديو يوتيوب
        specificFieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>📝 قالب «سؤال ثقافي قياسي»</span>
              ${this._editingQuestionId ? `<span class="aqs-badge aqs-badge-draft">تعديل: ${escapeHtml(this._editingQuestionId)}</span>` : ""}
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">النقاط *</label>
                ${this._renderPointsButtons(f.points)}
              </div>
              <div class="aqs-field">
                <label class="aqs-label">معرّف السؤال (اختياري — يُولَّد تلقائياً)</label>
                <input type="text" class="aqs-input" data-form-field="id" placeholder="يُولَّد تلقائياً إن تُرك فارغاً" value="${escapeHtml(f.id)}" ${this._editingQuestionId ? "disabled" : ""} />
              </div>
            </div>
            <div class="aqs-field">
              <label class="aqs-label">نص السؤال *</label>
              <textarea class="aqs-textarea" data-form-field="question" placeholder="اكتب نص السؤال بوضوح...">${escapeHtml(f.question)}</textarea>
            </div>
            <div class="aqs-field">
              <label class="aqs-label">الإجابة الصحيحة *</label>
              <input type="text" class="aqs-input" data-form-field="answer" placeholder="اكتب الإجابة المعتمدة..." value="${escapeHtml(f.answer)}" />
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field" style="margin-bottom:0;">
                <label class="aqs-label">التلميح (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="hint" placeholder="تلميح يساعد اللاعب عند طلبه..." value="${escapeHtml(f.hint)}" />
              </div>
              <div class="aqs-field" style="margin-bottom:0;">
                <label class="aqs-label">الشرح / المعلومة الإثرائية (اختياري)</label>
                <input type="text" class="aqs-input" data-form-field="explanation" placeholder="تظهر بعد كشف الإجابة..." value="${escapeHtml(f.explanation)}" />
              </div>
            </div>
          </div>
          ${this._renderOptionalMediaSection(cat)}
        `;
      }

      return `
        <div class="aqs-template-bar">${templateBarHtml}</div>
        ${validatorHtml}
        ${specificFieldsHtml}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="save-question" ${this._syncState === "saving" ? "disabled" : ""}>
              ${this._editingQuestionId ? "💾 حفظ التعديل فوراً في Firebase" : "🚀 حفظ السؤال ونشره فوراً في Firebase"}
            </button>
            <button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="preview-form">
              👁️ معاينة كما يراها اللاعب
            </button>
          </div>
          <div style="display:flex;gap:8px;">
            ${this._editingQuestionId ? `<button type="button" class="aqs-btn" data-aqs-action="cancel-edit">إلغاء التعديل والبدء بسؤال جديد</button>` : `<button type="button" class="aqs-btn" data-aqs-action="reset-form">🧹 تفريغ الحقول</button>`}
          </div>
        </div>
      `;
    }

    _renderPointsButtons(currentPts) {
      return `
        <div class="aqs-points-group">
          ${[200, 400, 600]
            .map(
              (p) => `
                <button type="button" class="aqs-pts-btn p${p}${Number(currentPts) === p ? " active" : ""}" data-set-points="${p}">
                  ${p}
                </button>
              `
            )
            .join("")}
        </div>
      `;
    }

    _renderOptionalMediaSection(cat) {
      const f = this._form;
      const ytId = extractYouTubeId(f.videoId || f.videoUrl);
      return `
        <div class="aqs-panel">
          <div class="aqs-panel-title">
            <span>🖼️🎬 إرفاق صورة أو مقطع فيديو يوتيوب اختياري (متاح لأي فئة حتى لو نصية)</span>
            <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-opt-media">
              ${this._attachMediaOpen ? "إخفاء الوسائط ▲" : "إرفاق صورة / فيديو ▼"}
            </button>
          </div>
          ${
            this._attachMediaOpen
              ? `<div class="aqs-grid-2">
                  <div class="aqs-field">
                    <label class="aqs-label">صورة السؤال (questionImage)</label>
                    <div style="display:flex;gap:6px;">
                      <input type="text" class="aqs-input" data-form-field="questionImage" placeholder="رابط أو رفع صورة..." value="${escapeHtml(f.questionImage)}" />
                      <label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">
                        📤 رفع
                        <input type="file" accept="image/*" hidden data-upload-target="questionImage" />
                      </label>
                    </div>
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">صورة الإجابة (answerImage)</label>
                    <div style="display:flex;gap:6px;">
                      <input type="text" class="aqs-input" data-form-field="answerImage" placeholder="رابط أو رفع صورة الإجابة..." value="${escapeHtml(f.answerImage)}" />
                      <label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">
                        📤 رفع
                        <input type="file" accept="image/*" hidden data-upload-target="answerImage" />
                      </label>
                    </div>
                  </div>
                </div>
                <div class="aqs-grid-3">
                  <div class="aqs-field" style="margin-bottom:0;">
                    <label class="aqs-label">رابط فيديو يوتيوب (اختياري)</label>
                    <input type="text" class="aqs-input" data-form-field="videoUrl" placeholder="https://youtu.be/..." value="${escapeHtml(f.videoUrl || f.videoId)}" />
                  </div>
                  <div class="aqs-field" style="margin-bottom:0;">
                    <label class="aqs-label">بداية الفيديو (ث)</label>
                    <input type="number" class="aqs-input" data-form-field="startTime" min="0" value="${escapeHtml(f.startTime)}" />
                  </div>
                  <div class="aqs-field" style="margin-bottom:0;">
                    <label class="aqs-label">نهاية الفيديو (ث)</label>
                    <input type="number" class="aqs-input" data-form-field="endTime" min="1" value="${escapeHtml(f.endTime)}" />
                  </div>
                </div>
                ${
                  f.questionImage || ytId
                    ? `<div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                        ${f.questionImage ? `<img src="${escapeHtml(f.questionImage)}" alt="" style="height:70px;border-radius:8px;border:1px solid rgba(56,189,248,0.35);" />` : ""}
                        ${ytId ? `<span class="aqs-badge aqs-badge-pub">🎬 تم ربط فيديو يوتيوب (${escapeHtml(ytId)})</span>` : ""}
                      </div>`
                    : ""
                }`
              : `<div class="aqs-hint-note">يمكنك إرفاق صورة للسؤال أو للإجابة أو مقطع يوتيوب قصير داخل فئة «${escapeHtml(cat ? cat.name : "")}» بضغطة زر.</div>`
          }
        </div>
      `;
    }

    _renderQuestionBrowser(cat) {
      const items = this._getFilteredBrowserQuestions();
      const visible = items.slice(0, this._browserLimit);

      return `
        <div class="aqs-panel">
          <div class="aqs-browser-toolbar">
            <div class="aqs-filter-pills">
              <button type="button" class="aqs-pill${this._browserScope === "category" ? " active" : ""}" data-b-scope="category">الفئة المحددة فقط</button>
              <button type="button" class="aqs-pill${this._browserScope === "all" ? " active" : ""}" data-b-scope="all">🌐 كل البنك</button>
            </div>
            <input type="search" id="aqs-browser-search" class="aqs-input" style="flex:1;min-width:200px;" placeholder="🔍 ابحث بالنص أو الإجابة أو المعرّف (ID)..." value="${escapeHtml(this._browserSearch)}" />
            <select class="aqs-select" style="width:auto;" id="aqs-browser-points">
              <option value="all"${this._browserPoints === "all" ? " selected" : ""}>كل النقاط</option>
              <option value="200"${this._browserPoints === "200" ? " selected" : ""}>200</option>
              <option value="400"${this._browserPoints === "400" ? " selected" : ""}>400</option>
              <option value="600"${this._browserPoints === "600" ? " selected" : ""}>600</option>
            </select>
            <select class="aqs-select" style="width:auto;" id="aqs-browser-type">
              <option value="all"${this._browserType === "all" ? " selected" : ""}>كل الأنواع</option>
              <option value="text"${this._browserType === "text" ? " selected" : ""}>📝 نصي</option>
              <option value="image"${this._browserType === "image" ? " selected" : ""}>🖼️ صور</option>
              <option value="video"${this._browserType === "video" ? " selected" : ""}>🎬 فيديو</option>
              <option value="who-am-i"${this._browserType === "who-am-i" ? " selected" : ""}>🕵️ من أنا؟</option>
              <option value="charades"${this._browserType === "charades" ? " selected" : ""}>🎭 من غير كلام</option>
            </select>
            <select class="aqs-select" style="width:auto;" id="aqs-browser-status">
              <option value="all"${this._browserStatus === "all" ? " selected" : ""}>الكل</option>
              <option value="active"${this._browserStatus === "active" ? " selected" : ""}>مفعّل</option>
              <option value="disabled"${this._browserStatus === "disabled" ? " selected" : ""}>معطّل مؤقتاً</option>
            </select>
          </div>
          <div class="aqs-hint-note" style="margin-bottom:10px;">
            النتائج: <strong>${items.length}</strong> سؤال ${items.length > visible.length ? `(يُعرض أول ${visible.length})` : ""}
          </div>
          <div class="aqs-q-list">
            ${
              visible.length === 0
                ? `<div class="aqs-hint-note" style="text-align:center;padding:24px;">لا توجد أسئلة مطابقة لخيارات البحث.</div>`
                : visible
                    .map(({ q, cat: qCat }) => {
                      const vt = String(q.visualType || "normal").toLowerCase();
                      return `
                        <article class="aqs-q-row${q.disabled ? " is-disabled" : ""}">
                          <div class="aqs-q-row-head">
                            <div class="aqs-q-badges">
                              <span class="aqs-badge" style="background:rgba(56,189,248,0.18);color:#7dd3fc;">${Number(q.points) || 200} نقطة</span>
                              <span class="aqs-badge" style="background:rgba(148,163,184,0.16);color:#cbd5e1;">${escapeHtml(qCat.icon || "🎯")} ${escapeHtml(qCat.name)}</span>
                              <code style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(q.id)}</code>
                              ${vt !== "normal" ? `<span class="aqs-badge aqs-badge-whoami">${escapeHtml(vt)}</span>` : ""}
                              ${q.questionImage ? `<span class="aqs-badge aqs-badge-pub">🖼️ صورة</span>` : ""}
                              ${q.videoId || q.videoUrl ? `<span class="aqs-badge aqs-badge-draft">🎬 فيديو</span>` : ""}
                              ${q.disabled ? `<span class="aqs-badge aqs-badge-archived">⏸️ معطّل مؤقتاً</span>` : ""}
                            </div>
                            <div class="aqs-q-actions">
                              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-q-edit="${escapeHtml(q.id)}" data-q-cat="${escapeHtml(qCat.id)}">✏️ تعديل</button>
                              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-gold" data-q-preview="${escapeHtml(q.id)}" data-q-cat="${escapeHtml(qCat.id)}">👁️ معاينة</button>
                              <button type="button" class="aqs-btn aqs-btn-xs" data-q-move="${escapeHtml(q.id)}" data-q-cat="${escapeHtml(qCat.id)}">📦 نقل</button>
                              <button type="button" class="aqs-btn aqs-btn-xs" data-q-toggle="${escapeHtml(q.id)}" data-q-cat="${escapeHtml(qCat.id)}">${q.disabled ? "▶️ تفعيل" : "⏸️ تعطيل"}</button>
                              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-q-del="${escapeHtml(q.id)}" data-q-cat="${escapeHtml(qCat.id)}">🗑️</button>
                            </div>
                          </div>
                          <div class="aqs-q-text">${escapeHtml(q.question)}</div>
                          ${
                            vt === "who-am-i" && Array.isArray(q.clues) && q.clues.length > 0
                              ? `<div class="aqs-hint-note">🕵️ التلميحات (${q.clues.length}): ${q.clues.map((c, idx) => `[${idx + 1}] ${escapeHtml(c)}`).join(" • ")}</div>`
                              : ""
                          }
                          <div class="aqs-q-answer">✅ الإجابة: ${escapeHtml(q.answer)}</div>
                        </article>
                      `;
                    })
                    .join("")
            }
          </div>
          ${
            items.length > visible.length
              ? `<div style="text-align:center;margin-top:12px;">
                  <button type="button" class="aqs-btn" data-aqs-action="load-more-q">عرض المزيد (${items.length - visible.length} متبقي)</button>
                </div>`
              : ""
          }
        </div>
      `;
    }

    _renderBulkJsonTab(cat) {
      const a = this._bulkAnalysis;
      return `
        <div class="aqs-panel">
          <div class="aqs-panel-title">
            <span>📦 الاستيراد الجماعي الذكي (Bulk JSON Import)</span>
            <label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">
              📂 تحميل ملف .json
              <input type="file" accept=".json,application/json" hidden id="aqs-bulk-file-input" />
            </label>
          </div>
          <p class="aqs-hint-note" style="margin-top:0;">
            الصق ملف <code>taaleelah-bank.json</code> كامل <code>{"categories":[...]}</code>، أو كائن فئة واحدة <code>{"id":"...","name":"...","questions":[...]}</code>، أو مصفوفة أسئلة <code>[...]</code> لإضافتها مباشرة داخل الفئة المحددة (${cat ? escapeHtml(cat.name) : "—"}).
          </p>
          <div class="aqs-field">
            <textarea id="aqs-bulk-textarea" class="aqs-textarea" style="min-height:190px;direction:ltr;text-align:left;font-family:monospace;font-size:0.82rem;" placeholder='{\n  "categories": [\n    {\n      "id": "fb-who-am-i-pro",\n      "name": "من أنا؟ (كروي)",\n      "group": "football",\n      "visualType": "who-am-i",\n      "questions": [\n        {\n          "points": 600,\n          "visualType": "who-am-i",\n          "cluePenalty": 150,\n          "question": "السؤال الأساسي...",\n          "clues": ["تلميح 1", "تلميح 2", "تلميح 3"],\n          "answer": "الإجابة"\n        }\n      ]\n    }\n  ]\n}'>${escapeHtml(this._bulkRawText)}</textarea>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="analyze-bulk">🔍 فحص وتحليل JSON وكشف التكرار</button>
            ${
              a
                ? `<label style="display:flex;align-items:center;gap:6px;font-size:0.82rem;cursor:pointer;">
                    <input type="checkbox" id="aqs-bulk-skip-dup"${this._bulkSkipDuplicates ? " checked" : ""} />
                    <span>تخطي الأسئلة المكررة تلقائياً (${a.duplicateQuestions.length})</span>
                  </label>`
                : ""
            }
          </div>

          ${
            this._bulkProgress
              ? `<div style="margin-top:12px;">
                  <div id="aqs-bulk-progress-label" class="aqs-hint-note">${escapeHtml(this._bulkProgress.label)}</div>
                  <div class="aqs-progress-track"><div id="aqs-bulk-progress-fill" class="aqs-progress-fill" style="width:${this._bulkProgress.percent}%"></div></div>
                </div>`
              : ""
          }

          ${
            a
              ? `<div class="aqs-panel" style="margin-top:14px;background:rgba(9,15,31,0.85);">
                  <div class="aqs-panel-title">📊 ملخص الفحص قبل التوزيع والحفظ</div>
                  <div class="aqs-grid-3" style="margin-bottom:12px;">
                    <div class="aqs-validator-box is-ok" style="margin:0;">✅ أسئلة جديدة صالحة: <strong>${a.validQuestions.length}</strong></div>
                    <div class="aqs-validator-box is-warn" style="margin:0;">🔁 مكررات مكتشفة: <strong>${a.duplicateQuestions.length}</strong></div>
                    <div class="aqs-validator-box ${a.invalidRows.length ? "is-error" : "is-ok"}" style="margin:0;">❌ أخطاء بنية: <strong>${a.invalidRows.length}</strong></div>
                  </div>
                  <div class="aqs-hint-note" style="margin-bottom:10px;">
                    فئات جديدة ستُنشأ: <strong>${a.newCats.length}</strong> ${a.newCats.length ? `(${a.newCats.map((c) => escapeHtml(c.name)).join("، ")})` : ""} • فئات قائمة ستُحدّث: <strong>${a.existingCatsCount}</strong>
                  </div>
                  ${
                    a.invalidRows.length > 0
                      ? `<div class="aqs-validator-box is-error">${a.invalidRows.slice(0, 6).map(escapeHtml).join("<br/>")}${a.invalidRows.length > 6 ? `<br/>... و ${a.invalidRows.length - 6} أخرى` : ""}</div>`
                      : ""
                  }
                  <button type="button" class="aqs-btn aqs-btn-emerald" data-aqs-action="execute-bulk" ${this._syncState === "saving" ? "disabled" : ""}>
                    🚀 استيراد وتوزيع الأسئلة على فئاتها وحفظها في Firebase
                  </button>
                </div>`
              : ""
          }
        </div>
      `;
    }

    _renderCategoryModal() {
      const m = this._catModal;
      const d = m.data;
      const isCreate = m.mode === "create";
      const isBase = !isCreate && this._baseCatIds.has(d.id);
      const grp = PLATFORM_GROUPS.find((g) => g.id === d.groupId) || PLATFORM_GROUPS[PLATFORM_GROUPS.length - 1];

      return `
        <div class="aqs-modal-backdrop" data-close-modal="cat">
          <div class="aqs-modal-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>${isCreate ? "➕ إنشاء فئة فرعية جديدة" : `⚙️ تعديل فئة: ${escapeHtml(d.name)}`}</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="cat">✕</button>
            </div>
            <div class="aqs-modal-body">
              <div class="aqs-grid-2">
                <div>
                  <div class="aqs-field">
                    <label class="aqs-label">اسم الفئة *</label>
                    <input type="text" class="aqs-input" data-cm-field="name" value="${escapeHtml(d.name)}" placeholder="مثال: من أنا؟ — أساطير الكرة" />
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">المعرّف (ID) ${isCreate ? "(اختياري، إنجليزي)" : "(ثابت)"}</label>
                    <input type="text" class="aqs-input" data-cm-field="id" value="${escapeHtml(d.id)}" placeholder="fb-who-am-i-pro" ${isCreate ? "" : "disabled"} />
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">المجموعة الرئيسية (group)</label>
                    <select class="aqs-select" data-cm-field="groupId">
                      ${PLATFORM_GROUPS.map((g) => `<option value="${g.id}"${g.id === d.groupId ? " selected" : ""}>${g.icon} ${g.label}</option>`).join("")}
                    </select>
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">نمط الفئة الافتراضي</label>
                    <select class="aqs-select" data-cm-field="visualType">
                      <option value=""${!d.visualType ? " selected" : ""}>📝 قياسي (200 / 400 / 600)</option>
                      <option value="who-am-i"${d.visualType === "who-am-i" ? " selected" : ""}>🕵️ من أنا؟ (جميع البطاقات 600 + تلميحات متدرجة)</option>
                      <option value="video"${d.visualType === "video" ? " selected" : ""}>🎬 مشاهد فيديو يوتيوب</option>
                      <option value="blur"${d.visualType === "blur" ? " selected" : ""}>👁️ تحديات بصرية وصور</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div class="aqs-field">
                    <label class="aqs-label">معاينة فورية للغلاف كما سيراه اللاعبون</label>
                    <div class="aqs-cover-preview-card" style="border-color:${escapeHtml(d.color || "#38bdf8")};">
                      <img src="${escapeHtml(d.coverPhoto || DEFAULT_COVER)}" alt="" onerror="this.src='${DEFAULT_COVER}'" />
                      <div class="aqs-cover-preview-content">
                        <span style="font-size:1.7rem;">${escapeHtml(d.icon || "🎯")}</span>
                        <div>
                          <div style="font-weight:800;font-size:1rem;color:#fff;">${escapeHtml(d.name || "اسم الفئة")}</div>
                          <div style="font-size:0.75rem;color:#cbd5e1;">${grp.icon} ${escapeHtml(grp.label)} • ${d.isActive !== false ? "منشورة" : "مسودة مخفية"}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">صورة الغلاف (coverPhoto): رفع أو رابط مباشر</label>
                    <div style="display:flex;gap:6px;">
                      <input type="text" class="aqs-input" data-cm-field="coverPhoto" value="${escapeHtml(d.coverPhoto || "")}" placeholder="https://... أو images/..." />
                      <label class="aqs-btn aqs-btn-primary" style="cursor:pointer;">
                        📤 رفع
                        <input type="file" accept="image/*" hidden id="aqs-cm-cover-upload" />
                      </label>
                    </div>
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">حالة الظهور للاعبين</label>
                    <div class="aqs-filter-pills">
                      <button type="button" class="aqs-pill${d.isActive !== false ? " active" : ""}" data-cm-active="true">🟢 منشورة (تظهر للاعبين)</button>
                      <button type="button" class="aqs-pill${d.isActive === false ? " active" : ""}" data-cm-active="false">🔒 مسودة (مخفية عن اللاعبين)</button>
                    </div>
                  </div>
                </div>
              </div>

              <div class="aqs-grid-2">
                <div class="aqs-field">
                  <label class="aqs-label">الأيقونة</label>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input type="text" class="aqs-input" style="width:70px;text-align:center;" data-cm-field="icon" value="${escapeHtml(d.icon || "🎯")}" />
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      ${ICON_PRESETS.slice(0, 12).map((ic) => `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-cm-pick-icon="${ic}">${ic}</button>`).join("")}
                    </div>
                  </div>
                </div>
                <div class="aqs-field">
                  <label class="aqs-label">اللون</label>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    <input type="color" data-cm-field="color" value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : "#06b6d4")}" style="width:42px;height:34px;border:none;background:none;cursor:pointer;" />
                    ${COLOR_PRESETS.map((cl) => `<button type="button" data-cm-pick-color="${cl}" style="width:24px;height:24px;border-radius:50%;border:2px solid ${d.color === cl ? "#fff" : "transparent"};background:${cl};cursor:pointer;"></button>`).join("")}
                  </div>
                </div>
              </div>

              <div class="aqs-field" style="margin-bottom:0;">
                <label class="aqs-label">الوصف المختصر</label>
                <input type="text" class="aqs-input" data-cm-field="description" value="${escapeHtml(d.description || "")}" placeholder="وصف مختصر يظهر تحت اسم الفئة..." />
              </div>
            </div>
            <div class="aqs-modal-foot" style="justify-content:space-between;">
              <div style="display:flex;gap:6px;">
                ${
                  !isCreate
                    ? `<button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="archive-cat">${d.archived ? "♻️ استعادة من الأرشيف" : "📦 أرشفة وإخفاء"}</button>
                       ${!isBase ? `<button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="delete-cat-perm">🗑️ حذف نهائي</button>` : ""}`
                    : ""
                }
              </div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="aqs-btn" data-close-modal="cat">إلغاء</button>
                <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="save-cat-modal">💾 حفظ الفئة فوراً</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    _renderLivePreviewModal() {
      const pm = this._previewModal;
      const q = pm.q;
      const cat = pm.cat;
      const vt = String(q.visualType || "normal").toLowerCase();
      const isWhoAmI = vt === "who-am-i";
      const clues = isWhoAmI && Array.isArray(q.clues) ? q.clues : [];
      const pen = Number(q.cluePenalty) > 0 ? Number(q.cluePenalty) : 150;
      const curPts = isWhoAmI ? Math.max(0, 600 - pm.revealedClues * pen) : Number(q.points) || 200;
      const remClues = Math.max(0, clues.length - pm.revealedClues);
      const ytId = extractYouTubeId(q.videoId || q.videoUrl);

      let visualBody = "";
      if (ytId) {
        const st = Number(q.startTime) || 0;
        const et = pm.showAnswer && Number(q.revealEndTime) > Number(q.endTime || 0) ? Number(q.revealEndTime) : Number(q.endTime) || st + 15;
        visualBody = `<div class="aqs-media-preview-box" style="margin-top:12px;"><iframe class="aqs-video-iframe" src="https://www.youtube.com/embed/${encodeURIComponent(ytId)}?start=${Math.floor(st)}&end=${Math.floor(et)}&rel=0" allowfullscreen></iframe></div>`;
      } else if (Array.isArray(q.images) && q.images.length > 0) {
        visualBody = `
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:12px;">
            ${q.images
              .map(
                (u, i, arr) => `
                  <img src="${escapeHtml(u)}" alt="" style="max-width:210px;max-height:170px;border-radius:10px;border:1px solid rgba(56,189,248,0.35);" />
                  ${vt === "multi-image" && q.showPlus && i < arr.length - 1 ? `<strong style="font-size:1.6rem;color:#38bdf8;">+</strong>` : ""}
                `
              )
              .join("")}
          </div>`;
      } else if (q.questionImage) {
        const st =
          pm.showAnswer
            ? ""
            : vt === "blur"
              ? `filter:blur(${Number(q.blurLevel) || 12}px);`
              : vt === "zoom"
                ? `transform:scale(${Number(q.zoomLevel) || 3.5});transform-origin:${escapeHtml(q.zoomOrigin || "center")};`
                : "";
        visualBody = `<div class="aqs-media-preview-box" style="margin-top:12px;"><img src="${escapeHtml(q.questionImage)}" alt="" style="${st}" /></div>`;
      }

      return `
        <div class="aqs-modal-backdrop" data-close-modal="preview">
          <div class="aqs-modal-card" data-stop-prop="1">
            <div class="aqs-modal-head" style="background:rgba(15,23,42,0.96);">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span>${escapeHtml((cat && cat.icon) || "🎯")} <strong>${escapeHtml((cat && cat.name) || "")}</strong></span>
                <span class="aqs-badge" style="background:rgba(245,158,11,0.22);color:#fde68a;font-size:0.86rem;padding:4px 11px;">
                  ${isWhoAmI && pm.revealedClues > 0 ? `<span style="text-decoration:line-through;opacity:0.65;margin-left:5px;">600</span> ${curPts} نقطة` : `${curPts} نقطة`}
                </span>
                ${vt !== "normal" ? `<span class="aqs-badge aqs-badge-whoami">${escapeHtml(vt)}</span>` : ""}
              </div>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="preview">✕ إغلاق المعاينة</button>
            </div>

            <div class="aqs-modal-body" style="text-align:center;">
              <div style="font-size:1.22rem;font-weight:800;line-height:1.65;padding:12px;border-radius:12px;background:rgba(30,41,59,0.55);border:1px solid rgba(148,163,184,0.18);">
                ${escapeHtml(q.question || "—")}
              </div>
              ${visualBody}

              ${
                isWhoAmI
                  ? `<div style="margin-top:14px;">
                      <button type="button" class="aqs-btn aqs-btn-gold" data-preview-action="next-clue" ${remClues <= 0 ? "disabled" : ""}>
                        ${remClues <= 0 ? "✓ تم عرض جميع التلميحات" : `🕵️ أظهر تلميح (-${pen} نقطة) • متبقي ${remClues}`}
                      </button>
                      ${
                        pm.revealedClues > 0
                          ? `<div class="who-am-i-clues-list" style="margin-top:12px;">
                              ${clues
                                .slice(0, pm.revealedClues)
                                .map(
                                  (c, idx) => `
                                    <div class="who-am-i-clue-item">
                                      <span class="who-am-i-clue-badge">تلميح ${idx + 1}</span>
                                      <span class="who-am-i-clue-text">${escapeHtml(c)}</span>
                                      <span class="who-am-i-clue-cost">-${pen}</span>
                                    </div>
                                  `
                                )
                                .join("")}
                            </div>`
                          : ""
                      }
                    </div>`
                  : q.hint
                    ? `<div class="aqs-hint-note" style="margin-top:10px;">💡 التلميح: ${escapeHtml(q.hint)}</div>`
                    : ""
              }

              ${
                pm.showAnswer
                  ? `<div style="margin-top:16px;padding:14px;border-radius:12px;background:rgba(16,185,129,0.16);border:1px solid rgba(52,211,153,0.45);">
                      <div style="font-size:0.8rem;color:#6ee7b7;font-weight:800;">✅ الإجابة الصحيحة (تُمنح للفائز: ${curPts} نقطة)</div>
                      <div style="font-size:1.25rem;font-weight:900;color:#fff;margin-top:4px;">${escapeHtml(q.answer)}</div>
                      ${q.explanation ? `<div style="font-size:0.86rem;color:#cbd5e1;margin-top:6px;">${escapeHtml(q.explanation)}</div>` : ""}
                      ${q.answerImage ? `<img src="${escapeHtml(q.answerImage)}" alt="" style="max-height:170px;border-radius:10px;margin-top:10px;" />` : ""}
                    </div>`
                  : ""
              }
            </div>

            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn aqs-btn-emerald" data-preview-action="toggle-answer">
                ${pm.showAnswer ? "🙈 إخفاء الإجابة" : "✅ إظهار الإجابة كما يراها اللاعب"}
              </button>
              <button type="button" class="aqs-btn" data-close-modal="preview">إغلاق</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderMoveQuestionModal() {
      const m = this._moveQModal;
      return `
        <div class="aqs-modal-backdrop" data-close-modal="moveQ">
          <div class="aqs-modal-card" style="max-width:480px;" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>📦 نقل السؤال (${escapeHtml(m.q.id)}) إلى فئة أخرى</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="moveQ">✕</button>
            </div>
            <div class="aqs-modal-body">
              <p class="aqs-hint-note" style="margin-top:0;">${escapeHtml(String(m.q.question || "").slice(0, 120))}</p>
              <div class="aqs-field">
                <label class="aqs-label">اختر الفئة المستهدفة</label>
                <select class="aqs-select" id="aqs-move-q-target">
                  ${this._catalog
                    .filter((c) => !c.archived)
                    .map(
                      (c) => `<option value="${escapeHtml(c.id)}"${c.id === m.fromCatId ? " selected" : ""}>${escapeHtml(c.icon || "🎯")} ${escapeHtml(c.name)} (${c.id})</option>`
                    )
                    .join("")}
                </select>
              </div>
            </div>
            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn" data-close-modal="moveQ">إلغاء</button>
              <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="confirm-move-q">📦 تأكيد النقل والحفظ</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderParityModal() {
      const r = this._parityModal;
      if (!r) return "";
      const visibleGroups = (r.groupBreakdown || []).filter((g) => g.categoriesCount > 0 || g.isCoreBankGroup);

      return `
        <div class="aqs-modal-backdrop" data-close-modal="parity">
          <div class="aqs-modal-card aqs-parity-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>🔍 تقرير فحص التطابق الشامل (اللعبة ↔ الاستوديو)</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="parity">✕ إغلاق</button>
            </div>
            <div class="aqs-modal-body">
              <div class="aqs-validator-box ${r.allPassed ? "is-ok" : "is-warn"}">
                <strong>${r.allPassed ? "✅ تطابق كامل 100% — جميع فئات اللعبة والدول العربية الـ 22 ظاهرة وقابلة للتعديل!" : "⚠️ توجد ملاحظات تطابق تتطلب المراجعة:"}</strong>
                <div style="margin-top:4px;font-size:0.78rem;opacity:0.9;">
                  تمت طباعة التقرير التفصيلي أيضاً في كونسول المتصفح (Console).
                </div>
              </div>

              <div class="aqs-parity-metrics">
                <div class="aqs-parity-stat">
                  <span class="aqs-parity-stat-label">فئات الاستوديو</span>
                  <strong>${r.studioTotalCategories.toLocaleString("ar-EG")}</strong>
                  <span class="aqs-hint-note">اللعبة: ${r.gameTotalCategories.toLocaleString("ar-EG")}</span>
                </div>
                <div class="aqs-parity-stat">
                  <span class="aqs-parity-stat-label">أسئلة الاستوديو</span>
                  <strong>${r.studioTotalQuestions.toLocaleString("ar-EG")}</strong>
                  <span class="aqs-hint-note">اللعبة: ${r.gameTotalQuestions.toLocaleString("ar-EG")}</span>
                </div>
                <div class="aqs-parity-stat">
                  <span class="aqs-parity-stat-label">الدول العربية (22)</span>
                  <strong style="color:${r.arabPresentCount === 22 ? "#4ade80" : "#fbbf24"};">${r.arabPresentCount} / 22</strong>
                  <span class="aqs-hint-note">${r.arabTotalQuestions.toLocaleString("ar-EG")} سؤال • قابلة للتعديل: ${r.arabEditableCount}</span>
                </div>
                <div class="aqs-parity-stat">
                  <span class="aqs-parity-stat-label">فئات مخفية/مفقودة</span>
                  <strong style="color:${r.missingInStudio.length === 0 && r.hiddenInSidebar.length === 0 ? "#4ade80" : "#f87171"};">${r.missingInStudio.length + r.hiddenInSidebar.length}</strong>
                  <span class="aqs-hint-note">مفقودة: ${r.missingInStudio.length} • مخفية: ${r.hiddenInSidebar.length}</span>
                </div>
              </div>

              ${
                r.missingInStudio.length > 0
                  ? `<div class="aqs-validator-box is-error" style="margin-top:10px;">
                      <strong>فئات موجودة في اللعبة ومفقودة من الاستوديو (${r.missingInStudio.length}):</strong><br/>
                      ${r.missingInStudio.map((m) => `<code>${escapeHtml(m.id)}</code> (${escapeHtml(m.name)} — ${m.questionsCount} سؤال)`).join(" • ")}
                    </div>`
                  : ""
              }

              <div class="aqs-panel" style="margin-top:12px;">
                <div class="aqs-panel-title">
                  <span>🗺️ فحص فئات الدول العربية الـ 22 (اضغط على أي دولة لفتحها وتعديلها فوراً)</span>
                  <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-parity-jump-group="arab-countries">عرض الـ 22 دولة في الشريط الجانبي</button>
                </div>
                <div class="aqs-parity-arab-grid">
                  ${r.arabCountries
                    .map(
                      (a) => `
                        <button type="button" class="aqs-parity-arab-chip${a.present && a.editable ? " is-ok" : " is-miss"}" data-parity-jump-cat="${escapeHtml(a.id)}" ${a.present ? "" : "disabled"} title="${escapeHtml(a.id)} • المجموعة: ${escapeHtml(a.group)}">
                          <span>${escapeHtml(a.icon || "🏳️")} ${escapeHtml(a.name)}</span>
                          <span class="aqs-parity-arab-meta">${a.present ? `${a.questionsCount} سؤال ✓` : "مفقودة ✕"}</span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              </div>

              <div class="aqs-panel" style="margin-bottom:0;">
                <div class="aqs-panel-title">
                  <span>📂 توزيع المجموعات الرئيسية (${visibleGroups.length} مجموعة)</span>
                </div>
                <div class="aqs-parity-groups-grid">
                  ${visibleGroups
                    .map(
                      (g) => `
                        <button type="button" class="aqs-parity-group-row" data-parity-jump-group="${escapeHtml(g.id)}">
                          <span>${g.icon} ${escapeHtml(g.label)} <code style="font-size:0.7rem;color:#94a3b8;">(${escapeHtml(g.id)})</code></span>
                          <span class="aqs-hint-note"><strong>${g.categoriesCount}</strong> فئة • <strong>${g.questionsCount.toLocaleString("ar-EG")}</strong> سؤال</span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              </div>
            </div>
            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="parity-check">🔄 إعادة الفحص</button>
              <button type="button" class="aqs-btn" data-close-modal="parity">إغلاق</button>
            </div>
          </div>
        </div>
      `;
    }

    /* =========================================================
       ربط الأحداث (Event Binding)
       ========================================================= */
    _bindEvents() {
      const root = this._el;
      if (!root) return;

      // إيقاف انتشار النقر في الأزرار الداخلية
      root.querySelectorAll("[data-stop-prop]").forEach((el) => {
        el.addEventListener("click", (e) => e.stopPropagation());
      });

      // أزرار الإجراءات العامة
      root.querySelectorAll("[data-aqs-action]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const act = btn.dataset.aqsAction;
          if (act === "close-studio") this.close();
          else if (act === "toggle-more-menu") {
            this._mobileMoreMenuOpen = !this._mobileMoreMenuOpen;
            this._render();
          } else if (act === "mobile-back-list") {
            this._mobileView = "list";
            this._mobileMoreMenuOpen = false;
            this._render();
            if (this._el) this._el.scrollTop = 0;
          } else if (act === "dismiss-banner") {
            this._banner = null;
            this._render();
          } else if (act === "refresh-fb") {
            this._mobileMoreMenuOpen = false;
            this._refreshFromFirebase();
          } else if (act === "parity-check") {
            this._mobileMoreMenuOpen = false;
            this.runParityCheck({ openModal: true, logToConsole: true });
          } else if (act === "toggle-all-groups") {
            const groupIds = PLATFORM_GROUPS.map((g) => g.id);
            const allCollapsed = groupIds.every((id) => this._collapsedGroups.has(id));
            if (allCollapsed) {
              this._collapsedGroups.clear();
            } else {
              groupIds.forEach((id) => this._collapsedGroups.add(id));
            }
            this._render();
          } else if (act === "export-json") {
            this._mobileMoreMenuOpen = false;
            this._exportUnifiedBankJson();
          } else if (act === "open-bulk") {
            this._activeTab = "bulk";
            this._mobileView = "detail";
            this._mobileMoreMenuOpen = false;
            this._render();
            if (this._el) this._el.scrollTop = 0;
          } else if (act === "new-category") {
            this._catModal = {
              mode: "create",
              data: {
                id: "",
                name: "",
                icon: "🎯",
                color: "#06b6d4",
                description: "",
                groupId: "general-misc",
                coverPhoto: "",
                visualType: "",
                isActive: true,
                archived: false
              }
            };
            this._render();
          } else if (act === "save-cat-modal") this._saveCategoryModal();
          else if (act === "archive-cat" && this._catModal) this._archiveOrDeleteCategory(this._catModal.data.id, false);
          else if (act === "delete-cat-perm" && this._catModal) this._archiveOrDeleteCategory(this._catModal.data.id, true);
          else if (act === "save-question") this._saveQuestionNow();
          else if (act === "reset-form" || act === "cancel-edit") {
            this._editingQuestionId = null;
            this._forceIgnoreDupWarning = false;
            this._form = this._createEmptyForm(this._template);
            this._banner = null;
            this._render();
          } else if (act === "preview-form") {
            const cat = this._getSelectedCategory();
            const qObj = this._buildQuestionFromForm(cat);
            this._previewModal = { q: qObj, cat, revealedClues: 0, showAnswer: false };
            this._render();
          } else if (act === "toggle-opt-media") {
            this._attachMediaOpen = !this._attachMediaOpen;
            this._render();
          } else if (act === "toggle-visual-raw") {
            this._visualCompareRaw = !this._visualCompareRaw;
            this._render();
          } else if (act === "add-multi-img") {
            if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
            this._form.images.push("");
            this._render();
          } else if (act === "test-memory-timer") {
            this._clearMemoryTestTimer();
            this._memoryTestRemaining = Math.max(3, Number(this._form.memorySeconds) || 6);
            this._render();
            this._memoryTestTimer = setInterval(() => {
              this._memoryTestRemaining--;
              if (this._memoryTestRemaining <= 0) {
                clearInterval(this._memoryTestTimer);
                this._memoryTestTimer = null;
                this._memoryTestRemaining = -1;
              }
              this._render();
            }, 1000);
          } else if (act === "load-more-q") {
            this._browserLimit += 50;
            this._render();
          } else if (act === "analyze-bulk") this._analyzeBulkJson();
          else if (act === "execute-bulk") this._executeBulkImport();
          else if (act === "confirm-move-q") {
            const sel = root.querySelector("#aqs-move-q-target");
            if (sel) this._confirmMoveQuestion(sel.value);
          }
        });
      });

      // إغلاق النوافذ المنبثقة الداخلية
      root.querySelectorAll("[data-close-modal]").forEach((el) => {
        el.addEventListener("click", (e) => {
          if (e.target !== el && el.classList.contains("aqs-modal-backdrop")) return;
          const m = el.dataset.closeModal;
          if (m === "cat") this._catModal = null;
          else if (m === "preview") this._previewModal = null;
          else if (m === "moveQ") this._moveQModal = null;
          else if (m === "parity") this._parityModal = null;
          this._render();
        });
      });

      root.querySelectorAll("[data-group-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.groupFilter || "all";
          this._catGroupFilter = gid;
          if (gid !== "all") {
            this._collapsedGroups.delete(gid);
          }
          this._render();
        });
      });

      root.querySelectorAll("[data-parity-jump-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cid = btn.dataset.parityJumpCat;
          if (!cid) return;
          const cat = this._catalog.find((c) => c.id === cid);
          if (!cat) return;
          this._parityModal = null;
          const effG = this._getEffectiveGroupId(cat);
          this._catGroupFilter = effG;
          this._collapsedGroups.delete(effG);
          this._selectCategory(cid);
          this._activeTab = "browser";
          this._mobileView = "detail";
          this._render();
        });
      });

      root.querySelectorAll("[data-parity-jump-group]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.parityJumpGroup || "all";
          this._parityModal = null;
          this._catGroupFilter = gid;
          if (gid !== "all") this._collapsedGroups.delete(gid);
          this._mobileView = "list";
          this._render();
        });
      });

      // أحداث الشريط الجانبي (بحث، فلتر، طي المجموعات، اختيار فئة، نقل، ترتيب، تعديل)
      const catSearchEl = root.querySelector("#aqs-cat-search-input");
      if (catSearchEl) {
        catSearchEl.addEventListener("input", (e) => {
          const pos = e.target.selectionStart;
          this._catSearch = e.target.value;
          this._render();
          const next = this._el && this._el.querySelector("#aqs-cat-search-input");
          if (next) {
            next.focus();
            if (pos !== null) next.setSelectionRange(pos, pos);
          }
        });
      }

      root.querySelectorAll("[data-cat-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._catStatusFilter = btn.dataset.catFilter || "all";
          this._render();
        });
      });

      root.querySelectorAll("[data-toggle-group]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.toggleGroup;
          if (this._collapsedGroups.has(gid)) this._collapsedGroups.delete(gid);
          else this._collapsedGroups.add(gid);
          this._render();
        });
      });

      root.querySelectorAll("[data-select-cat]").forEach((card) => {
        card.addEventListener("click", () => {
          this._selectCategory(card.dataset.selectCat);
          this._mobileView = "detail";
          this._mobileMoreMenuOpen = false;
          this._render();
          if (this._el) this._el.scrollTop = 0;
        });
      });

      root.querySelectorAll("[data-move-cat-group]").forEach((sel) => {
        sel.addEventListener("change", () => {
          this._moveCategoryToGroup(sel.dataset.moveCatGroup, sel.value);
        });
      });

      root.querySelectorAll("[data-reorder-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._reorderCategoryInGroup(btn.dataset.reorderCat, Number(btn.dataset.dir) || 0);
        });
      });

      root.querySelectorAll("[data-edit-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const cat = this._catalog.find((c) => c.id === btn.dataset.editCat);
          if (!cat) return;
          this._catModal = {
            mode: "edit",
            data: {
              id: cat.id,
              name: cat.name,
              icon: cat.icon || "🎯",
              color: cat.color || "#06b6d4",
              description: cat.description || "",
              groupId: cat.group || "general-misc",
              coverPhoto: cat.coverPhoto || "",
              visualType: cat.visualType || "",
              isActive: cat.isActive !== false,
              archived: cat.archived === true,
              sortOrder: cat.sortOrder
            }
          };
          this._render();
        });
      });

      // تبويبات مساحة العمل والقوالب
      root.querySelectorAll("[data-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._activeTab = btn.dataset.tab || "builder";
          this._render();
        });
      });

      root.querySelectorAll("[data-select-tpl]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextTpl = btn.dataset.selectTpl;
          this._template = nextTpl;
          if (nextTpl === "who-am-i") this._form.points = 600;
          this._render();
        });
      });

      // حقول نموذج السؤال
      root.querySelectorAll("[data-set-points]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._form.points = Number(btn.dataset.setPoints) || 200;
          this._render();
        });
      });

      root.querySelectorAll("[data-form-field]").forEach((el) => {
        const key = el.dataset.formField;
        const isLiveRerender = ["visualSubtype", "charadesType", "videoMode", "blurLevel", "zoomLevel", "memorySeconds"].includes(key);
        const evt = el.tagName === "SELECT" ? "change" : "input";
        el.addEventListener(evt, (e) => {
          const val = e.target.value;
          this._form[key] = val;
          if (key === "videoUrl") {
            const extracted = extractYouTubeId(val);
            if (extracted !== this._form.videoId) {
              this._form.videoId = extracted;
              this._render();
              return;
            }
          }
          if (key === "answer" && this._template === "charades") {
            const p = this._el && this._el.querySelector("#aqs-charades-preview");
            const subType = this._form.charadesType === "__custom__" ? this._form.charadesCustomType : this._form.charadesType;
            if (p) p.textContent = buildCharadesQuestionText(subType, val);
          }
          if (isLiveRerender) {
            this._render();
          }
        });
        if (["questionImage", "answerImage", "question", "answer", "startTime", "endTime", "revealEndTime", "cluePenalty"].includes(key)) {
          el.addEventListener("change", () => {
            this._render();
          });
        }
      });

      root.querySelectorAll("[data-form-checkbox]").forEach((chk) => {
        chk.addEventListener("change", () => {
          this._form[chk.dataset.formCheckbox] = Boolean(chk.checked);
          this._render();
        });
      });

      root.querySelectorAll("[data-clue-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          const idx = Number(el.dataset.clueIdx);
          if (!Array.isArray(this._form.clues)) this._form.clues = ["", "", ""];
          this._form.clues[idx] = el.value;
        });
      });

      root.querySelectorAll("[data-zoom-origin]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._form.zoomOrigin = btn.dataset.zoomOrigin;
          this._render();
        });
      });

      root.querySelectorAll("[data-video-seg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._form.videoPreviewSegment = btn.dataset.videoSeg;
          this._render();
        });
      });

      root.querySelectorAll("[data-multi-img-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          const idx = Number(el.dataset.multiImgIdx);
          if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
          this._form.images[idx] = el.value;
        });
        el.addEventListener("blur", () => this._render());
      });

      root.querySelectorAll("[data-del-multi-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delMultiIdx);
          if (Array.isArray(this._form.images) && this._form.images.length > 2) {
            this._form.images.splice(idx, 1);
            this._render();
          }
        });
      });

      // رفع صور السؤال المضغوطة
      root.querySelectorAll("[data-upload-target]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          const target = inp.dataset.uploadTarget;
          this._setBanner("info", "⏳ جاري ضغط ورفع الصورة...");
          this._render();
          try {
            const res = await compressAndUploadImage(file, { mode: "question", categoryId: this._selectedCatId });
            this._form[target] = res.url;
            this._setBanner("success", `✅ تم تجهيز الصورة بنجاح (${res.via === "cloudinary" ? "Cloudinary" : "WebP مضغوط"}).`);
          } catch (err) {
            this._setBanner("error", err.message || "فشل معالجة الصورة.");
          }
          this._render();
        });
      });

      root.querySelectorAll("[data-upload-multi-idx]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          const idx = Number(inp.dataset.uploadMultiIdx);
          this._setBanner("info", "⏳ جاري ضغط ورفع الصورة...");
          this._render();
          try {
            const res = await compressAndUploadImage(file, { mode: "question", categoryId: this._selectedCatId });
            if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
            this._form.images[idx] = res.url;
            this._setBanner("success", "✅ تم تجهيز الصورة بنجاح.");
          } catch (err) {
            this._setBanner("error", err.message || "فشل معالجة الصورة.");
          }
          this._render();
        });
      });

      const dupChk = root.querySelector("#aqs-ignore-dup-chk");
      if (dupChk) {
        dupChk.addEventListener("change", () => {
          this._forceIgnoreDupWarning = Boolean(dupChk.checked);
        });
      }

      // أحداث متصفح الأسئلة
      root.querySelectorAll("[data-b-scope]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._browserScope = btn.dataset.bScope;
          this._browserLimit = 50;
          this._render();
        });
      });

      const bSearch = root.querySelector("#aqs-browser-search");
      if (bSearch) {
        bSearch.addEventListener("input", (e) => {
          const pos = e.target.selectionStart;
          this._browserSearch = e.target.value;
          this._browserLimit = 50;
          this._render();
          const next = this._el && this._el.querySelector("#aqs-browser-search");
          if (next) {
            next.focus();
            if (pos !== null) next.setSelectionRange(pos, pos);
          }
        });
      }

      const bindSelect = (selector, prop) => {
        const el = root.querySelector(selector);
        if (el) {
          el.addEventListener("change", () => {
            this[prop] = el.value;
            this._browserLimit = 50;
            this._render();
          });
        }
      };
      bindSelect("#aqs-browser-points", "_browserPoints");
      bindSelect("#aqs-browser-type", "_browserType");
      bindSelect("#aqs-browser-status", "_browserStatus");

      const findQuestion = (qid, cid) => {
        const cat = this._catalog.find((c) => c.id === cid);
        const q = cat && (cat.questions || []).find((x) => x && x.id === qid);
        return { q, cat };
      };

      root.querySelectorAll("[data-q-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const { q } = findQuestion(btn.dataset.qEdit, btn.dataset.qCat);
          if (q) this._loadQuestionIntoEditor(q);
        });
      });

      root.querySelectorAll("[data-q-preview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const { q, cat } = findQuestion(btn.dataset.qPreview, btn.dataset.qCat);
          if (q) {
            this._previewModal = { q, cat, revealedClues: 0, showAnswer: false };
            this._render();
          }
        });
      });

      root.querySelectorAll("[data-q-move]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const { q } = findQuestion(btn.dataset.qMove, btn.dataset.qCat);
          if (q) {
            this._moveQModal = { q, fromCatId: btn.dataset.qCat };
            this._render();
          }
        });
      });

      root.querySelectorAll("[data-q-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const { q } = findQuestion(btn.dataset.qToggle, btn.dataset.qCat);
          if (q) this._toggleQuestionDisabled(q);
        });
      });

      root.querySelectorAll("[data-q-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const { q } = findQuestion(btn.dataset.qDel, btn.dataset.qCat);
          if (q) this._deleteQuestion(q);
        });
      });

      // أحداث Bulk JSON
      const bulkTa = root.querySelector("#aqs-bulk-textarea");
      if (bulkTa) {
        bulkTa.addEventListener("input", () => {
          this._bulkRawText = bulkTa.value;
        });
      }
      const bulkFile = root.querySelector("#aqs-bulk-file-input");
      if (bulkFile) {
        bulkFile.addEventListener("change", () => {
          const file = bulkFile.files && bulkFile.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            this._bulkRawText = String(reader.result || "");
            this._analyzeBulkJson();
          };
          reader.readAsText(file, "utf-8");
        });
      }
      const bulkSkipChk = root.querySelector("#aqs-bulk-skip-dup");
      if (bulkSkipChk) {
        bulkSkipChk.addEventListener("change", () => {
          this._bulkSkipDuplicates = Boolean(bulkSkipChk.checked);
        });
      }

      // أحداث نافذة تعديل/إنشاء الفئة
      if (this._catModal) {
        root.querySelectorAll("[data-cm-field]").forEach((el) => {
          const key = el.dataset.cmField;
          const evt = el.tagName === "SELECT" || el.type === "color" ? "change" : "input";
          el.addEventListener(evt, (e) => {
            this._catModal.data[key] = e.target.value;
            if (key === "name") {
              const titleEl = root.querySelector(".aqs-cover-preview-content > div > div:first-child");
              if (titleEl) titleEl.textContent = e.target.value || "اسم الفئة";
            } else if (key === "icon") {
              const iconEl = root.querySelector(".aqs-cover-preview-content > span:first-child");
              if (iconEl) iconEl.textContent = e.target.value || "🎯";
            } else if (key === "coverPhoto") {
              const imgEl = root.querySelector(".aqs-cover-preview-card > img");
              if (imgEl) imgEl.src = e.target.value || DEFAULT_COVER;
            } else if (key === "groupId" || key === "color") {
              this._render();
            }
          });
        });
        root.querySelectorAll("[data-cm-active]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this._catModal.data.isActive = btn.dataset.cmActive === "true";
            this._render();
          });
        });
        root.querySelectorAll("[data-cm-pick-icon]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this._catModal.data.icon = btn.dataset.cmPickIcon;
            this._render();
          });
        });
        root.querySelectorAll("[data-cm-pick-color]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this._catModal.data.color = btn.dataset.cmPickColor;
            this._render();
          });
        });
        const cmUpload = root.querySelector("#aqs-cm-cover-upload");
        if (cmUpload) {
          cmUpload.addEventListener("change", async () => {
            const file = cmUpload.files && cmUpload.files[0];
            if (!file) return;
            this._setBanner("info", "⏳ جاري ضغط وتجهيز صورة الغلاف (600×400 WebP)...");
            this._render();
            try {
              const res = await compressAndUploadImage(file, { mode: "cover", categoryId: this._catModal.data.id || "covers" });
              this._catModal.data.coverPhoto = res.url;
              this._setBanner("success", `✅ تم تجهيز الغلاف بنجاح (${res.via === "cloudinary" ? "Cloudinary" : "WebP مضغوط"}).`);
            } catch (err) {
              this._setBanner("error", err.message || "فشل معالجة الغلاف.");
            }
            this._render();
          });
        }
      }

      // أحداث نافذة معاينة اللاعب
      if (this._previewModal) {
        root.querySelectorAll("[data-preview-action]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const act = btn.dataset.previewAction;
            if (act === "next-clue") {
              const maxC = Array.isArray(this._previewModal.q.clues) ? this._previewModal.q.clues.length : 0;
              if (this._previewModal.revealedClues < maxC) {
                this._previewModal.revealedClues++;
              }
            } else if (act === "toggle-answer") {
              this._previewModal.showAnswer = !this._previewModal.showAnswer;
            }
            this._render();
          });
        });
      }
    }
  }

  const studioInstance = new AdminQuestionStudioController();
  window.AlMaidanAdminQuestionStudio = studioInstance;
})();
