/**
 * المنقّي الدفاعي لبيانات الشيت والملفات المحلية + كاش العمل دون إنترنت (Stale-While-Revalidate)
 * - ينقّي جميع صفوف الأسئلة والفئات القادمة من Google Sheets CSV أو JSON/الملفات المحلية
 * - يصفر تماماً (undefined) جميع الأعمدة البصرية لأسئلة normal لمنع أعطال الرموز العالقة (مثل , أو ],[ أو ]]})
 * - يتحقق بصرامة من points (200|400|600)، visualType، الأرقام البصرية بدون NaN، zoomOrigin، و showPlus
 * - يزيل المعرّفات المكررة (id) ويسجّلها في تقرير تشخيص «صحة البنك» دون إيقاف التطبيق
 * - يحفظ آخر نسخة صالحة ومنقّاة من الشيت محلياً للإقلاع الفوري دون إنترنت وتحديثها في الخلفية
 */
(function () {
  "use strict";

  const CACHE_STORAGE_KEY = "seen_jeem_sheets_bank_cache_v1";
  const CACHE_SCHEMA_VERSION = 2;

  const VALID_POINTS = new Set([200, 400, 600]);
  const APPROVED_VISUAL_TYPES = new Set([
    "normal",
    "blur",
    "zoom",
    "multi-image",
    "memory",
    "differences",
    "audio",
    "video",
    "who-am-i"
  ]);
  const LEGACY_LOCAL_VISUAL_TYPES = new Set(["spot-diff", "invert", "silhouette"]);
  const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|opus|webm)(\?|#|$)/i;

  const VISUAL_FIELD_KEYS = [
    "questionImage",
    "images",
    "blurLevel",
    "differencesCount",
    "zoomLevel",
    "zoomOrigin",
    "memorySeconds",
    "showPlus",
    "audioUrl",
    "audioStart",
    "audioEnd",
    "videoType",
    "videoUrl",
    "videoId",
    "videoMode",
    "startTime",
    "questionEndTime",
    "stopBeforeAnswer",
    "endTime",
    "answerEndTime",
    "revealEndTime"
  ];

  const DEFAULT_BLUR_LEVEL = 10;
  const MIN_BLUR_LEVEL = 2;
  const MAX_BLUR_LEVEL = 60;

  const DEFAULT_ZOOM_LEVEL = 3.8;
  const MIN_ZOOM_LEVEL = 1.2;
  const MAX_ZOOM_LEVEL = 10;

  const DEFAULT_MEMORY_SECONDS = 10;
  const MIN_MEMORY_SECONDS = 3;
  const MAX_MEMORY_SECONDS = 60;

  const VALID_ORIGIN_KEYWORDS = new Set(["center", "top", "bottom", "left", "right"]);

  /**
   * الكشف عن الرموز العالقة الناتجة عن بقايا JSON/CSV في خلايا الشيت مثل , أو ],[ أو ]]}
   * @param {string} str
   * @returns {boolean}
   */
  function isStuckJsonArtifact(str) {
    if (typeof str !== "string") return false;
    const trimmed = str.trim();
    if (!trimmed) return false;
    return /^[\s,\[\]\{\}"':;\\]+$/.test(trimmed);
  }

  /**
   * قراءة قيمة خلية من كائن صف مع تجاهل حالة الأحرف والمسافات في أسماء الأعمدة
   */
  function getCellRaw(rowObj, ...candidateKeys) {
    if (!rowObj || typeof rowObj !== "object") return undefined;
    for (let i = 0; i < candidateKeys.length; i++) {
      const exactKey = candidateKeys[i];
      if (Object.prototype.hasOwnProperty.call(rowObj, exactKey)) {
        return rowObj[exactKey];
      }
    }
    const keys = Object.keys(rowObj);
    for (let i = 0; i < candidateKeys.length; i++) {
      const target = candidateKeys[i].toLowerCase();
      for (let j = 0; j < keys.length; j++) {
        if (keys[j].trim().toLowerCase() === target) {
          return rowObj[keys[j]];
        }
      }
    }
    return undefined;
  }

  function hasNonEmptyRawValue(val) {
    if (val === undefined || val === null) return false;
    if (typeof val === "string") return val.trim().length > 0;
    if (Array.isArray(val)) return val.some((item) => hasNonEmptyRawValue(item));
    if (typeof val === "boolean") return val === true;
    if (typeof val === "number") return !Number.isNaN(val);
    return true;
  }

  function clampNumber(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  /**
   * تحليل رقم آمن مع حدود منطقية وقيمة افتراضية ومنع NaN تماماً
   */
  function sanitizeBoundedNumber(rawVal, { min, max, fallback, integer = false }) {
    if (rawVal === undefined || rawVal === null || (typeof rawVal === "string" && !rawVal.trim())) {
      return { value: fallback, usedDefault: true, wasInvalid: false };
    }
    const str = typeof rawVal === "string" ? rawVal.trim() : String(rawVal);
    if (isStuckJsonArtifact(str)) {
      return { value: fallback, usedDefault: true, wasInvalid: true };
    }
    const parsed = Number(str);
    if (!Number.isFinite(parsed)) {
      return { value: fallback, usedDefault: true, wasInvalid: true };
    }
    const clamped = clampNumber(parsed, min, max);
    const finalVal = integer ? Math.round(clamped) : Math.round(clamped * 100) / 100;
    const wasOutOfRange = finalVal !== parsed && (!integer || Math.round(parsed) !== parsed);
    return { value: finalVal, usedDefault: false, wasInvalid: wasOutOfRange };
  }

  /**
   * تحليل zoomOrigin بأمان (يقبل نسب مئوية مثل "50% 50%" أو كلمات محاذاة قياسية مع fallback إلى "center")
   * @param {unknown} rawVal
   * @returns {{ value: string, wasInvalid: boolean }}
   */
  function sanitizeZoomOrigin(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: "center", wasInvalid: false };
    }
    const trimmed = String(rawVal).trim().replace(/\s+/g, " ");
    if (!trimmed) {
      return { value: "center", wasInvalid: false };
    }
    if (isStuckJsonArtifact(trimmed)) {
      return { value: "center", wasInvalid: true };
    }

    // صيغة نسبتين مئويتين: "50% 50%" أو "38.5% 44%"
    const twoPctMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%$/);
    if (twoPctMatch) {
      const x = Number(twoPctMatch[1]);
      const y = Number(twoPctMatch[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const cx = clampNumber(Math.round(x * 10) / 10, 0, 100);
        const cy = clampNumber(Math.round(y * 10) / 10, 0, 100);
        return { value: `${cx}% ${cy}%`, wasInvalid: x < 0 || x > 100 || y < 0 || y > 100 };
      }
    }

    // صيغة نسبة مئوية واحدة: "50%"
    const onePctMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)%$/);
    if (onePctMatch) {
      const x = Number(onePctMatch[1]);
      if (Number.isFinite(x)) {
        const cx = clampNumber(Math.round(x * 10) / 10, 0, 100);
        return { value: `${cx}% 50%`, wasInvalid: x < 0 || x > 100 };
      }
    }

    // كلمات مفتاحية قياسية (center / top left / center center ...)
    const lowerParts = trimmed.toLowerCase().split(" ");
    if (
      lowerParts.length >= 1 &&
      lowerParts.length <= 2 &&
      lowerParts.every((part) => VALID_ORIGIN_KEYWORDS.has(part))
    ) {
      if (lowerParts.length === 1 || (lowerParts[0] === "center" && lowerParts[1] === "center")) {
        return { value: lowerParts[0], wasInvalid: false };
      }
      return { value: `${lowerParts[0]} ${lowerParts[1]}`, wasInvalid: false };
    }

    return { value: "center", wasInvalid: true };
  }

  /**
   * تحليل showPlus كقيمة منطقية صريحة (true فقط للقيم الصالحة مثل true | 'true' | 'TRUE' | '1')
   * @param {unknown} rawVal
   * @returns {{ value: boolean, wasInvalid: boolean }}
   */
  function sanitizeShowPlus(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: false, wasInvalid: false };
    }
    if (typeof rawVal === "boolean") {
      return { value: rawVal, wasInvalid: false };
    }
    if (typeof rawVal === "number") {
      if (rawVal === 1) return { value: true, wasInvalid: false };
      if (rawVal === 0) return { value: false, wasInvalid: false };
      return { value: false, wasInvalid: true };
    }
    const trimmed = String(rawVal).trim();
    if (!trimmed) {
      return { value: false, wasInvalid: false };
    }
    const lower = trimmed.toLowerCase();
    if (lower === "true" || trimmed === "1") {
      return { value: true, wasInvalid: false };
    }
    if (lower === "false" || trimmed === "0") {
      return { value: false, wasInvalid: false };
    }
    return { value: false, wasInvalid: true };
  }

  /**
   * تحويل روابط Google Drive الشائعة إلى روابط مباشرة صالحة للصور أو الصوتيات
   */
  function normalizeGoogleDriveUrl(url, kind = "image") {
    if (typeof url !== "string") return url;
    const t = url.trim();
    if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(t)) return t;
    let fileId = "";
    const m1 = t.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    const m2 = t.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m1 && m1[1]) fileId = m1[1];
    else if (m2 && m2[1]) fileId = m2[1];
    if (!fileId) return t;
    if (kind === "audio") {
      return `https://drive.google.com/uc?export=download&id=${fileId}`;
    }
    return `https://lh3.googleusercontent.com/d/${fileId}`;
  }

  /**
   * تنظيف مسار صورة مفردة مع تحويل روابط Google Drive ورفض أي بقايا JSON عالقة
   */
  function sanitizeImagePath(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: undefined, wasInvalid: false };
    }
    const trimmed = String(rawVal).trim();
    if (!trimmed) {
      return { value: undefined, wasInvalid: false };
    }
    if (isStuckJsonArtifact(trimmed) || /[\r\n]/.test(trimmed)) {
      return { value: undefined, wasInvalid: true };
    }
    // رفض النصوص العادية التي لا تحتوي على رابط أو مسار أو امتداد صورة
    if (
      !/^(https?:|data:|blob:|file:)/i.test(trimmed) &&
      !trimmed.includes("/") &&
      !/\.(webp|png|jpe?g|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(trimmed)
    ) {
      return { value: undefined, wasInvalid: true };
    }
    if (typeof window !== "undefined" && window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.normalizeUrl === "function") {
      return { value: window.AlMaidanSmartImage.normalizeUrl(trimmed), wasInvalid: false };
    }
    return { value: normalizeGoogleDriveUrl(trimmed, "image"), wasInvalid: false };
  }

  /**
   * تنظيف رابط أو DataURL مقطع صوتي مع تحويل روابط Google Drive
   */
  function sanitizeAudioUrl(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: undefined, wasInvalid: false };
    }
    const trimmed = String(rawVal).trim();
    if (!trimmed) {
      return { value: undefined, wasInvalid: false };
    }
    if (isStuckJsonArtifact(trimmed) || /[\r\n]/.test(trimmed)) {
      return { value: undefined, wasInvalid: true };
    }
    return { value: normalizeGoogleDriveUrl(trimmed, "audio"), wasInvalid: false };
  }

  function isLikelyAudioPath(str) {
    if (typeof str !== "string") return false;
    const t = str.trim();
    return /^data:audio\//i.test(t) || AUDIO_EXT_RE.test(t);
  }

  /**
   * استخراج معرّف فيديو يوتيوب (videoId) من أي صيغة رابط (watch?v= / youtu.be / shorts / embed / live) أو ID مباشر
   */
  function extractYouTubeVideoId(rawVal) {
    if (rawVal === undefined || rawVal === null) return "";
    const str = String(rawVal).trim();
    if (!str || isStuckJsonArtifact(str)) return "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const patterns = [
      /(?:youtube\.com\/watch\?[^#\s]*[?&]v=|youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/i,
      /youtu\.be\/([a-zA-Z0-9_-]{11})/i,
      /youtube\.com\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/i,
      /youtube-nocookie\.com\/embed\/([a-zA-Z0-9_-]{11})/i
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = str.match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    try {
      const u = new URL(str);
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    } catch (_err) {}
    return "";
  }

  function sanitizeVideoUrl(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: undefined, wasInvalid: false };
    }
    const trimmed = String(rawVal).trim();
    if (!trimmed) {
      return { value: undefined, wasInvalid: false };
    }
    if (isStuckJsonArtifact(trimmed) || /[\r\n]/.test(trimmed)) {
      return { value: undefined, wasInvalid: true };
    }
    return { value: trimmed, wasInvalid: false };
  }

  /**
   * تنظيف قائمة الصور المتعددة (سواء كانت مصفوفة أو نصاً مفصولاً بـ |)
   */
  function sanitizeImagesList(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: undefined, wasInvalid: false };
    }
    let parts = [];
    let hadInvalid = false;

    if (Array.isArray(rawVal)) {
      rawVal.forEach((item) => {
        const res = sanitizeImagePath(item);
        if (res.wasInvalid) hadInvalid = true;
        if (res.value) parts.push(res.value);
      });
    } else if (typeof rawVal === "string") {
      const trimmed = rawVal.trim();
      if (!trimmed) {
        return { value: undefined, wasInvalid: false };
      }
      if (isStuckJsonArtifact(trimmed)) {
        return { value: undefined, wasInvalid: true };
      }
      trimmed.split("|").forEach((segment) => {
        const res = sanitizeImagePath(segment);
        if (res.wasInvalid) hadInvalid = true;
        if (res.value) parts.push(res.value);
      });
    } else {
      return { value: undefined, wasInvalid: true };
    }

    return {
      value: parts.length > 0 ? parts : undefined,
      wasInvalid: hadInvalid
    };
  }

  function sanitizeOptionalText(rawVal) {
    if (rawVal === undefined || rawVal === null) {
      return { value: undefined, wasInvalid: false };
    }
    const trimmed = String(rawVal).trim();
    if (!trimmed) {
      return { value: undefined, wasInvalid: false };
    }
    if (isStuckJsonArtifact(trimmed)) {
      return { value: undefined, wasInvalid: true };
    }
    return { value: trimmed, wasInvalid: false };
  }

  /**
   * تنقية صف سؤال واحد بشكل دفاعي صارم ونقي (بدون آثار جانبية)
   *
   * @param {Record<string, any>} rawRow
   * @param {{ defaultCategoryId?: string, allowLegacyLocalVisuals?: boolean }} [options]
   */
  function sanitizeQuestionRow(rawRow, options = {}) {
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
      return {
        valid: false,
        question: null,
        rejectedReason: "non-object-row",
        hadStuckFieldsCleaned: false,
        cleanedFields: []
      };
    }

    const cleanedFields = [];

    const idRaw = getCellRaw(rawRow, "id");
    const id = typeof idRaw === "string" || typeof idRaw === "number" ? String(idRaw).trim() : "";

    const catIdRaw = getCellRaw(rawRow, "categoryId");
    const fallbackCatId = typeof options.defaultCategoryId === "string" ? options.defaultCategoryId.trim() : "";
    const categoryId =
      typeof catIdRaw === "string" && catIdRaw.trim() ? catIdRaw.trim() : fallbackCatId;

    const questionRaw = getCellRaw(rawRow, "question");
    const questionText = typeof questionRaw === "string" ? questionRaw.trim() : "";

    const answerRaw = getCellRaw(rawRow, "answer");
    const answerText =
      typeof answerRaw === "string" || typeof answerRaw === "number" ? String(answerRaw).trim() : "";

    if (
      !id ||
      isStuckJsonArtifact(id) ||
      !categoryId ||
      isStuckJsonArtifact(categoryId) ||
      !questionText ||
      isStuckJsonArtifact(questionText) ||
      !answerText ||
      isStuckJsonArtifact(answerText)
    ) {
      return {
        valid: false,
        question: null,
        rejectedReason: "missing-required-fields",
        hadStuckFieldsCleaned: false,
        cleanedFields: []
      };
    }

    // التحقق الصارم من النقاط: رقم صحيح ضمن 200 | 400 | 600 فقط
    const pointsRaw = getCellRaw(rawRow, "points", "po");
    const pointsStr =
      pointsRaw !== undefined && pointsRaw !== null ? String(pointsRaw).trim() : "";
    const pointsNum = pointsStr ? Number(pointsStr) : NaN;
    if (!Number.isInteger(pointsNum) || !VALID_POINTS.has(pointsNum)) {
      return {
        valid: false,
        question: null,
        rejectedReason: "invalid-points",
        hadStuckFieldsCleaned: false,
        cleanedFields: []
      };
    }

    // التحقق الصارم من visualType
    const vtRaw = getCellRaw(rawRow, "visualType");
    const vtTrimmed = vtRaw !== undefined && vtRaw !== null ? String(vtRaw).trim().toLowerCase() : "";
    let visualType = "normal";

    if (!vtTrimmed) {
      visualType = "normal";
    } else if (APPROVED_VISUAL_TYPES.has(vtTrimmed)) {
      visualType = vtTrimmed;
    } else if (options.allowLegacyLocalVisuals && LEGACY_LOCAL_VISUAL_TYPES.has(vtTrimmed)) {
      visualType = vtTrimmed;
    } else {
      visualType = "normal";
      cleanedFields.push("visualType");
    }

    // الحقول المشتركة لجميع أنواع الأسئلة (hint, explanation, answerImage)
    const hintRes = sanitizeOptionalText(getCellRaw(rawRow, "hint"));
    if (hintRes.wasInvalid) cleanedFields.push("hint");

    const explanationRes = sanitizeOptionalText(getCellRaw(rawRow, "explanation"));
    if (explanationRes.wasInvalid) cleanedFields.push("explanation");

    // تفعيل answerImage و mediaId بأمان لجميع أنواع الأسئلة (نصي، بصري، فروقات، صوتي، فيديو)
    const aImgRes = sanitizeImagePath(getCellRaw(rawRow, "answerImage"));
    if (aImgRes.wasInvalid) cleanedFields.push("answerImage");

    const mediaIdRes = sanitizeOptionalText(getCellRaw(rawRow, "mediaId"));
    if (mediaIdRes.wasInvalid) cleanedFields.push("mediaId");

    // التعرّف التلقائي على نمط «أوجد الفروقات» إذا وُجد differencesCount > 0 مع questionImage
    const rawDiffPreCheck = getCellRaw(rawRow, "differencesCount");
    const rawQImgPreCheck = sanitizeImagePath(getCellRaw(rawRow, "questionImage"));
    if (visualType === "normal" && hasNonEmptyRawValue(rawDiffPreCheck) && rawQImgPreCheck.value) {
      const preDiffNum = Number(String(rawDiffPreCheck).trim());
      if (Number.isFinite(preDiffNum) && preDiffNum > 0) {
        visualType = "differences";
      }
    }

    // التعرّف التلقائي على نمط «من أنا؟» إذا وُجدت مصفوفة clues أو كانت الفئة fb-who-am-i-pro
    const rawCluesPreCheck = getCellRaw(rawRow, "clues");
    const hasCluesPreCheck =
      (Array.isArray(rawCluesPreCheck) && rawCluesPreCheck.some((c) => String(c || "").trim().length > 0)) ||
      (rawCluesPreCheck && typeof rawCluesPreCheck === "object" && !Array.isArray(rawCluesPreCheck) && Object.values(rawCluesPreCheck).some((c) => String(c || "").trim().length > 0)) ||
      (typeof rawCluesPreCheck === "string" && rawCluesPreCheck.trim().length > 0);
    if (
      visualType === "normal" &&
      (hasCluesPreCheck || String(categoryId || "").trim().toLowerCase() === "fb-who-am-i-pro")
    ) {
      visualType = "who-am-i";
    }

    // حماية إلزامية لأسئلة normal: تصفير الأعمدة البصرية غير الصالحة مع الحفاظ على answerImage وquestionImage (إن وُجدت في الفئات الخاصة)
    if (visualType === "normal") {
      VISUAL_FIELD_KEYS.forEach((fieldKey) => {
        if (fieldKey === "questionImage") return;
        const rawFieldVal = getCellRaw(rawRow, fieldKey);
        if (fieldKey === "showPlus") {
          const spCheck = sanitizeShowPlus(rawFieldVal);
          if (spCheck.wasInvalid || spCheck.value === true) {
            cleanedFields.push(fieldKey);
          }
        } else if (hasNonEmptyRawValue(rawFieldVal)) {
          cleanedFields.push(fieldKey);
        }
      });

      if (rawQImgPreCheck.wasInvalid) cleanedFields.push("questionImage");

      const rawDisabled = getCellRaw(rawRow, "disabled");
      const disabledFlag = rawDisabled === true || String(rawDisabled || "").trim().toLowerCase() === "true" ? true : undefined;

      const cleanNormalQuestion = {
        id,
        categoryId,
        points: pointsNum,
        visualType: "normal",
        question: questionText,
        answer: answerText,
        questionImage: rawQImgPreCheck.value,
        answerImage: aImgRes.value,
        mediaId: mediaIdRes.value,
        images: undefined,
        hint: hintRes.value,
        explanation: explanationRes.value,
        ...(disabledFlag ? { disabled: true } : {}),
        blurLevel: undefined,
        differencesCount: undefined,
        zoomLevel: undefined,
        zoomOrigin: undefined,
        memorySeconds: undefined,
        showPlus: undefined,
        audioUrl: undefined,
        audioStart: undefined,
        audioEnd: undefined,
        videoType: undefined,
        videoUrl: undefined,
        videoId: undefined,
        videoMode: undefined,
        startTime: undefined,
        questionEndTime: undefined,
        stopBeforeAnswer: undefined,
        endTime: undefined,
        answerEndTime: undefined,
        revealEndTime: undefined
      };

      return {
        valid: true,
        question: cleanNormalQuestion,
        hadStuckFieldsCleaned: cleanedFields.length > 0,
        cleanedFields
      };
    }

    // معالجة آمنة لفئة «من أنا؟» (تحدي الـ 600 نقطة مع 3 تلميحات متدرجة)
    if (visualType === "who-am-i") {
      const rawClues = getCellRaw(rawRow, "clues");
      let cluesList = [];
      if (Array.isArray(rawClues)) {
        cluesList = rawClues.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 6);
      } else if (rawClues && typeof rawClues === "object") {
        cluesList = Object.keys(rawClues)
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => String(rawClues[k] || "").trim())
          .filter(Boolean)
          .slice(0, 6);
      } else if (typeof rawClues === "string" && rawClues.trim()) {
        const trimmed = rawClues.trim();
        if (trimmed.startsWith("[")) {
          try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
              cluesList = parsed.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 6);
            }
          } catch (_e) {
            cluesList = trimmed.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
          }
        } else {
          cluesList = trimmed.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
        }
      }
      const rawPenalty = getCellRaw(rawRow, "cluePenalty");
      const parsedPenalty = Number(rawPenalty);
      const cluePenalty = Number.isFinite(parsedPenalty) && parsedPenalty > 0 ? Math.round(parsedPenalty) : 150;
      const rawDisabled = getCellRaw(rawRow, "disabled");
      const disabledFlag = rawDisabled === true || String(rawDisabled || "").trim().toLowerCase() === "true" ? true : undefined;

      const cleanWhoAmIQuestion = {
        id,
        categoryId,
        points: 600,
        visualType: "who-am-i",
        question: questionText,
        answer: answerText,
        clues: cluesList,
        cluePenalty,
        questionImage: rawQImgPreCheck.value,
        answerImage: aImgRes.value,
        mediaId: mediaIdRes.value,
        hint: hintRes.value,
        explanation: explanationRes.value,
        ...(disabledFlag ? { disabled: true } : {})
      };

      return {
        valid: true,
        question: cleanWhoAmIQuestion,
        hadStuckFieldsCleaned: cleanedFields.length > 0,
        cleanedFields
      };
    }

    // معالجة آمنة لأسئلة التحديات البصرية والصوتية
    const qImgRes = rawQImgPreCheck;
    if (qImgRes.wasInvalid) cleanedFields.push("questionImage");

    const imgsRes = sanitizeImagesList(getCellRaw(rawRow, "images"));
    if (imgsRes.wasInvalid) cleanedFields.push("images");

    let blurLevel;
    const rawBlur = getCellRaw(rawRow, "blurLevel");
    if (visualType === "blur") {
      const blurRes = sanitizeBoundedNumber(rawBlur, {
        min: MIN_BLUR_LEVEL,
        max: MAX_BLUR_LEVEL,
        fallback: DEFAULT_BLUR_LEVEL,
        integer: false
      });
      if (blurRes.wasInvalid) cleanedFields.push("blurLevel");
      blurLevel = blurRes.value;
    } else if (hasNonEmptyRawValue(rawBlur)) {
      cleanedFields.push("blurLevel");
      blurLevel = undefined;
    }

    let zoomLevel;
    let zoomOrigin;
    const rawZoom = getCellRaw(rawRow, "zoomLevel");
    const rawOrigin = getCellRaw(rawRow, "zoomOrigin");
    if (visualType === "zoom") {
      const zoomRes = sanitizeBoundedNumber(rawZoom, {
        min: MIN_ZOOM_LEVEL,
        max: MAX_ZOOM_LEVEL,
        fallback: DEFAULT_ZOOM_LEVEL,
        integer: false
      });
      if (zoomRes.wasInvalid) cleanedFields.push("zoomLevel");
      zoomLevel = zoomRes.value;

      const originRes = sanitizeZoomOrigin(rawOrigin);
      if (originRes.wasInvalid) cleanedFields.push("zoomOrigin");
      zoomOrigin = originRes.value;
    } else {
      if (hasNonEmptyRawValue(rawZoom)) cleanedFields.push("zoomLevel");
      if (hasNonEmptyRawValue(rawOrigin)) cleanedFields.push("zoomOrigin");
      zoomLevel = undefined;
      zoomOrigin = undefined;
    }

    let memorySeconds;
    const rawMemory = getCellRaw(rawRow, "memorySeconds");
    if (visualType === "memory") {
      const memRes = sanitizeBoundedNumber(rawMemory, {
        min: MIN_MEMORY_SECONDS,
        max: MAX_MEMORY_SECONDS,
        fallback: DEFAULT_MEMORY_SECONDS,
        integer: true
      });
      if (memRes.wasInvalid) cleanedFields.push("memorySeconds");
      memorySeconds = memRes.value;
    } else if (hasNonEmptyRawValue(rawMemory)) {
      cleanedFields.push("memorySeconds");
      memorySeconds = undefined;
    }

    let differencesCount;
    const rawDiff = getCellRaw(rawRow, "differencesCount");
    if (visualType === "spot-diff" || visualType === "differences") {
      if (hasNonEmptyRawValue(rawDiff)) {
        const diffRes = sanitizeBoundedNumber(rawDiff, {
          min: 1,
          max: 20,
          fallback: 5,
          integer: true
        });
        if (diffRes.wasInvalid) cleanedFields.push("differencesCount");
        differencesCount = diffRes.value;
      } else if (visualType === "differences") {
        differencesCount = 5;
      }
    } else if (hasNonEmptyRawValue(rawDiff)) {
      cleanedFields.push("differencesCount");
      differencesCount = undefined;
    }

    let audioUrl;
    let audioStart;
    let audioEnd;
    let finalQuestionImage = qImgRes.value;
    let finalImages = imgsRes.value;
    // فرض قراءة الحقل الصحيح بدقة حسب النوع البصري (questionImage للمفردة، و images المفصولة بـ | للمتعددة)
    if (visualType === "multi-image" || visualType === "spot-diff") {
      finalQuestionImage = undefined;
    } else if (visualType !== "audio") {
      finalImages = undefined;
    }
    if (visualType === "audio") {
      const rawAudioUrl = getCellRaw(rawRow, "audioUrl", "questionAudio");
      const aUrlRes = sanitizeAudioUrl(rawAudioUrl);
      if (aUrlRes.wasInvalid) cleanedFields.push("audioUrl");
      if (aUrlRes.value) {
        audioUrl = aUrlRes.value;
      } else if (finalQuestionImage && isLikelyAudioPath(finalQuestionImage)) {
        audioUrl = normalizeGoogleDriveUrl(finalQuestionImage, "audio");
        finalQuestionImage = undefined;
      }

      const rawStart = getCellRaw(rawRow, "audioStart");
      if (hasNonEmptyRawValue(rawStart)) {
        const stRes = sanitizeBoundedNumber(rawStart, { min: 0, max: 3600, fallback: 0, integer: false });
        if (stRes.wasInvalid) cleanedFields.push("audioStart");
        audioStart = stRes.value;
      }
      const rawEnd = getCellRaw(rawRow, "audioEnd");
      if (hasNonEmptyRawValue(rawEnd)) {
        const endRes = sanitizeBoundedNumber(rawEnd, { min: 0, max: 3600, fallback: 0, integer: false });
        if (endRes.wasInvalid) cleanedFields.push("audioEnd");
        if (endRes.value > (audioStart || 0)) {
          audioEnd = endRes.value;
        }
      }
    }

    let videoType;
    let videoUrl;
    let videoId;
    let videoMode;
    let startTime;
    let questionEndTime;
    let stopBeforeAnswer;
    let endTime;
    let answerEndTime;
    let revealEndTime;
    if (visualType === "video") {
      const rawVUrl = getCellRaw(rawRow, "videoUrl");
      const vUrlRes = sanitizeVideoUrl(rawVUrl);
      if (vUrlRes.wasInvalid) cleanedFields.push("videoUrl");
      videoUrl = vUrlRes.value;

      const rawVId = getCellRaw(rawRow, "videoId");
      const extractedFromId = extractYouTubeVideoId(rawVId);
      const extractedFromUrl = !extractedFromId && videoUrl ? extractYouTubeVideoId(videoUrl) : "";
      if (extractedFromId) {
        videoId = extractedFromId;
      } else if (extractedFromUrl) {
        videoId = extractedFromUrl;
      }

      const rawVType = String(getCellRaw(rawRow, "videoType") || "").trim().toLowerCase();
      if (rawVType === "youtube" || rawVType === "mp4") {
        videoType = rawVType;
      } else {
        videoType = videoId && (!videoUrl || Boolean(extractedFromUrl)) ? "youtube" : "mp4";
      }

      const rawVMode = String(getCellRaw(rawRow, "videoMode") || "").trim().toLowerCase();
      videoMode = rawVMode === "complete-scene" ? "complete-scene" : "scene-question";

      const rawStartT = getCellRaw(rawRow, "startTime");
      if (hasNonEmptyRawValue(rawStartT)) {
        const stRes = sanitizeBoundedNumber(rawStartT, { min: 0, max: 36000, fallback: 0, integer: false });
        if (stRes.wasInvalid) cleanedFields.push("startTime");
        startTime = stRes.value;
      } else {
        startTime = 0;
      }

      const rawQEnd = getCellRaw(rawRow, "questionEndTime");
      if (hasNonEmptyRawValue(rawQEnd)) {
        const qeRes = sanitizeBoundedNumber(rawQEnd, { min: 0, max: 36000, fallback: 0, integer: false });
        if (qeRes.wasInvalid) cleanedFields.push("questionEndTime");
        if (qeRes.value > (startTime || 0)) {
          questionEndTime = qeRes.value;
        }
      }

      const rawStopBefore = getCellRaw(rawRow, "stopBeforeAnswer");
      if (hasNonEmptyRawValue(rawStopBefore)) {
        const sbRes = sanitizeBoundedNumber(rawStopBefore, { min: 0, max: 36000, fallback: 0, integer: false });
        if (sbRes.wasInvalid) cleanedFields.push("stopBeforeAnswer");
        if (sbRes.value > (startTime || 0)) {
          stopBeforeAnswer = sbRes.value;
          if (questionEndTime === undefined) questionEndTime = sbRes.value;
        }
      }

      const rawEndT = getCellRaw(rawRow, "endTime");
      if (hasNonEmptyRawValue(rawEndT)) {
        const endRes = sanitizeBoundedNumber(rawEndT, { min: 0, max: 36000, fallback: 0, integer: false });
        if (endRes.wasInvalid) cleanedFields.push("endTime");
        if (endRes.value > (startTime || 0)) {
          endTime = endRes.value;
        }
      }

      const effectiveStop = questionEndTime !== undefined ? questionEndTime : (endTime || startTime || 0);
      const rawAnsEnd = getCellRaw(rawRow, "answerEndTime");
      if (hasNonEmptyRawValue(rawAnsEnd)) {
        const ansRes = sanitizeBoundedNumber(rawAnsEnd, { min: 0, max: 36000, fallback: 0, integer: false });
        if (ansRes.wasInvalid) cleanedFields.push("answerEndTime");
        if (ansRes.value > effectiveStop) {
          answerEndTime = ansRes.value;
        }
      }

      const rawRevEnd = getCellRaw(rawRow, "revealEndTime");
      if (hasNonEmptyRawValue(rawRevEnd)) {
        const revRes = sanitizeBoundedNumber(rawRevEnd, { min: 0, max: 36000, fallback: 0, integer: false });
        if (revRes.wasInvalid) cleanedFields.push("revealEndTime");
        if (revRes.value > effectiveStop) {
          revealEndTime = revRes.value;
        }
      }
    }

    let showPlus;
    const rawShowPlus = getCellRaw(rawRow, "showPlus");
    if (visualType === "multi-image") {
      const spRes = sanitizeShowPlus(rawShowPlus);
      if (spRes.wasInvalid) cleanedFields.push("showPlus");
      showPlus = spRes.value;
    } else {
      const spRes = sanitizeShowPlus(rawShowPlus);
      if (spRes.wasInvalid || spRes.value === true) {
        cleanedFields.push("showPlus");
      }
      showPlus = undefined;
    }

    const rawDisabledVis = getCellRaw(rawRow, "disabled");
    const disabledVisFlag = rawDisabledVis === true || String(rawDisabledVis || "").trim().toLowerCase() === "true" ? true : undefined;

    const cleanVisualQuestion = {
      id,
      categoryId,
      points: pointsNum,
      visualType,
      question: questionText,
      answer: answerText,
      questionImage: finalQuestionImage,
      answerImage: aImgRes.value,
      mediaId: mediaIdRes.value,
      images: finalImages,
      hint: hintRes.value,
      explanation: explanationRes.value,
      ...(disabledVisFlag ? { disabled: true } : {}),
      blurLevel,
      differencesCount,
      zoomLevel,
      zoomOrigin,
      memorySeconds,
      showPlus,
      audioUrl,
      audioStart,
      audioEnd,
      videoType,
      videoUrl,
      videoId,
      videoMode,
      startTime,
      questionEndTime,
      stopBeforeAnswer,
      endTime,
      answerEndTime,
      revealEndTime
    };

    return {
      valid: true,
      question: cleanVisualQuestion,
      hadStuckFieldsCleaned: cleanedFields.length > 0,
      cleanedFields
    };
  }

  /**
   * تنقية صف فئة من الشيت أو الملفات المحلية
   */
  function sanitizeCategoryRow(rawCat) {
    if (!rawCat || typeof rawCat !== "object" || Array.isArray(rawCat)) return null;
    const idRaw = getCellRaw(rawCat, "id");
    const nameRaw = getCellRaw(rawCat, "name");
    const id = idRaw !== undefined && idRaw !== null ? String(idRaw).trim() : "";
    const name = nameRaw !== undefined && nameRaw !== null ? String(nameRaw).trim() : "";

    if (!id || !name || isStuckJsonArtifact(id) || isStuckJsonArtifact(name)) {
      return null;
    }

    const iconRaw = getCellRaw(rawCat, "icon");
    const icon = iconRaw && String(iconRaw).trim() && !isStuckJsonArtifact(String(iconRaw))
      ? String(iconRaw).trim()
      : "🎯";

    const colorRaw = getCellRaw(rawCat, "color");
    const colorTrimmed = colorRaw ? String(colorRaw).trim() : "";
    const color = /^#[0-9a-fA-F]{3,8}$|^rgba?\([^)]+\)$|^hsla?\([^)]+\)$/.test(colorTrimmed)
      ? colorTrimmed
      : "";

    const descRaw = getCellRaw(rawCat, "description");
    const description =
      descRaw && !isStuckJsonArtifact(String(descRaw)) ? String(descRaw).trim() : "";

    const groupRaw = getCellRaw(rawCat, "group");
    const group =
      groupRaw && !isStuckJsonArtifact(String(groupRaw))
        ? String(groupRaw).trim().toLowerCase()
        : undefined;

    const imageRes = sanitizeImagePath(getCellRaw(rawCat, "coverPhoto", "image", "coverImage", "imageUrl", "cover"));
    const mainCategoryRes = sanitizeOptionalText(getCellRaw(rawCat, "mainCategory", "section"));
    const mainIconRes = sanitizeOptionalText(getCellRaw(rawCat, "mainIcon"));
    const catVisualTypeRaw = getCellRaw(rawCat, "visualType");
    const catVisualType =
      catVisualTypeRaw && typeof catVisualTypeRaw === "string" && APPROVED_VISUAL_TYPES.has(catVisualTypeRaw.trim().toLowerCase())
        ? catVisualTypeRaw.trim().toLowerCase()
        : undefined;
    const rawSortOrder = getCellRaw(rawCat, "sortOrder");
    const parsedSortOrder = Number(rawSortOrder);
    const sortOrder = rawSortOrder !== undefined && rawSortOrder !== null && rawSortOrder !== "" && Number.isFinite(parsedSortOrder)
      ? parsedSortOrder
      : undefined;
    const rawIsActive = getCellRaw(rawCat, "isActive");
    const isActive = rawIsActive === false || String(rawIsActive || "").trim().toLowerCase() === "false" ? false : undefined;

    return {
      id,
      name,
      icon,
      color,
      description,
      ...(group ? { group } : {}),
      ...(imageRes.value ? { image: imageRes.value, coverPhoto: imageRes.value } : {}),
      ...(mainCategoryRes.value ? { mainCategory: mainCategoryRes.value } : {}),
      ...(mainIconRes.value ? { mainIcon: mainIconRes.value } : {}),
      ...(catVisualType ? { visualType: catVisualType } : {}),
      ...(sortOrder !== undefined ? { sortOrder } : {}),
      ...(isActive === false ? { isActive: false } : {}),
      questions: []
    };
  }

  /**
   * محلل CSV قياسي (RFC-4180)
   */
  function parseCSV(csvText) {
    if (typeof csvText !== "string") return [];
    const text = csvText.replace(/^\uFEFF/, "");
    if (!text.trim()) return [];

    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentField += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"' && currentField === "") {
          inQuotes = true;
        } else if (ch === ",") {
          currentRow.push(currentField);
          currentField = "";
        } else if (ch === "\r") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
          if (next === "\n") i++;
        } else if (ch === "\n") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
        } else {
          currentField += ch;
        }
      }
    }

    if (currentField !== "" || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim() !== ""));
    if (nonEmptyRows.length <= 1) return [];

    const headers = nonEmptyRows[0].map((h) => h.trim());
    const records = [];

    for (let r = 1; r < nonEmptyRows.length; r++) {
      const row = nonEmptyRows[r];
      const obj = {};
      headers.forEach((header, idx) => {
        if (!header) return;
        obj[header] = typeof row[idx] === "string" ? row[idx] : "";
      });
      records.push(obj);
    }

    return records;
  }

  /**
   * تنقية دفعة فئات محلية (مثل questions.js / extra-questions.js / المستوردة)
   */
  function sanitizeCategoriesTree(rawCategories, options = {}) {
    const safeList = Array.isArray(rawCategories) ? rawCategories : [];
    const seenIds = options.seenQuestionIds instanceof Set ? options.seenQuestionIds : new Set();
    const categories = [];
    const duplicateIds = [];
    let validQuestionsCount = 0;
    let cleanedRowsCount = 0;
    let rejectedRowsCount = 0;

    safeList.forEach((rawCat) => {
      if (!rawCat || typeof rawCat !== "object") return;
      if (rawCat._shellOnly && typeof rawCat.id === "string" && rawCat.id.trim()) {
        const shellCat = { id: rawCat.id.trim(), _shellOnly: true, questions: [] };
        const rawQs = Array.isArray(rawCat.questions) ? rawCat.questions : [];
        rawQs.forEach((rawQ) => {
          const res = sanitizeQuestionRow(rawQ, {
            defaultCategoryId: shellCat.id,
            allowLegacyLocalVisuals: Boolean(options.allowLegacyLocalVisuals)
          });
          if (!res.valid || !res.question) {
            rejectedRowsCount++;
            return;
          }
          if (seenIds.has(res.question.id)) {
            duplicateIds.push(res.question.id);
            return;
          }
          seenIds.add(res.question.id);
          if (res.hadStuckFieldsCleaned) cleanedRowsCount++;
          shellCat.questions.push(res.question);
          validQuestionsCount++;
        });
        if (shellCat.questions.length > 0) {
          categories.push(shellCat);
        }
        return;
      }

      const cleanCat = sanitizeCategoryRow(rawCat);
      if (!cleanCat) return;

      const rawQs = Array.isArray(rawCat.questions) ? rawCat.questions : [];
      rawQs.forEach((rawQ) => {
        const res = sanitizeQuestionRow(rawQ, {
          defaultCategoryId: cleanCat.id,
          allowLegacyLocalVisuals: Boolean(options.allowLegacyLocalVisuals)
        });
        if (!res.valid || !res.question) {
          rejectedRowsCount++;
          return;
        }
        if (seenIds.has(res.question.id)) {
          duplicateIds.push(res.question.id);
          return;
        }
        seenIds.add(res.question.id);
        if (res.hadStuckFieldsCleaned) cleanedRowsCount++;
        cleanCat.questions.push(res.question);
        validQuestionsCount++;
      });

      categories.push(cleanCat);
    });

    return {
      categories,
      diagnostics: {
        validQuestionsCount,
        cleanedRowsCount,
        rejectedRowsCount,
        duplicateCount: duplicateIds.length,
        duplicateIds
      }
    };
  }

  /**
   * تنقية وتحويل نصي CSV (الفئات + الأسئلة) من Google Sheets مع تقرير تشخيص مفصّل
   */
  function sanitizeSheetsCsvToCategories(categoriesCsvText, questionsCsvText, localKnownCategoryIds = []) {
    const catRows = parseCSV(categoriesCsvText);
    const qRows = parseCSV(questionsCsvText);
    const knownLocalSet = new Set(Array.isArray(localKnownCategoryIds) ? localKnownCategoryIds : []);

    const catMap = new Map();
    const orderedCats = [];

    catRows.forEach((row) => {
      const cleanCat = sanitizeCategoryRow(row);
      if (!cleanCat || catMap.has(cleanCat.id)) return;
      catMap.set(cleanCat.id, cleanCat);
      orderedCats.push(cleanCat);
    });

    const seenQuestionIds = new Set();
    const duplicateIds = [];
    let validQuestionsCount = 0;
    let cleanedRowsCount = 0;
    let rejectedRowsCount = 0;

    qRows.forEach((row) => {
      const res = sanitizeQuestionRow(row, { allowLegacyLocalVisuals: false });
      if (!res.valid || !res.question) {
        rejectedRowsCount++;
        return;
      }

      const qObj = res.question;
      if (seenQuestionIds.has(qObj.id)) {
        duplicateIds.push(qObj.id);
        return;
      }

      let targetCat = catMap.get(qObj.categoryId);
      if (!targetCat) {
        const themes = typeof window !== "undefined" ? window.SeenJeemCategoryThemes : null;
        const resolvedCountryId =
          themes && typeof themes.resolveArabCountryId === "function"
            ? themes.resolveArabCountryId(qObj.categoryId)
            : null;
        if (resolvedCountryId) {
          qObj.categoryId = resolvedCountryId;
          targetCat = catMap.get(resolvedCountryId);
          if (!targetCat) {
            targetCat = { id: resolvedCountryId, _shellOnly: true, questions: [] };
            catMap.set(resolvedCountryId, targetCat);
            orderedCats.push(targetCat);
          }
        }
      }
      if (!targetCat && knownLocalSet.has(qObj.categoryId)) {
        targetCat = { id: qObj.categoryId, _shellOnly: true, questions: [] };
        catMap.set(qObj.categoryId, targetCat);
        orderedCats.push(targetCat);
      }

      if (!targetCat) {
        rejectedRowsCount++;
        return;
      }

      seenQuestionIds.add(qObj.id);
      if (res.hadStuckFieldsCleaned) {
        cleanedRowsCount++;
      }
      targetCat.questions.push(qObj);
      validQuestionsCount++;
    });

    return {
      categories: orderedCats,
      realCategoriesCount: orderedCats.filter((c) => !c._shellOnly).length,
      questionsCount: validQuestionsCount,
      diagnostics: {
        totalRawRows: qRows.length,
        validQuestionsCount,
        cleanedRowsCount,
        rejectedRowsCount,
        duplicateCount: duplicateIds.length,
        duplicateIds
      }
    };
  }

  const SHEETS_CACHE_IDB_NAME = "taaleelah_sheets_bank_cache_db_v1";
  const SHEETS_CACHE_IDB_STORE = "kv";
  const SHEETS_CACHE_IDB_KEY = "sheetsBankPayload";
  let _pendingSheetsIdbWrite = null;

  function openSheetsCacheIdb() {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(SHEETS_CACHE_IDB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(SHEETS_CACHE_IDB_STORE)) {
            db.createObjectStore(SHEETS_CACHE_IDB_STORE);
          }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function idbGetSheetsCache() {
    const db = await openSheetsCacheIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(SHEETS_CACHE_IDB_STORE, "readonly");
        const req = tx.objectStore(SHEETS_CACHE_IDB_STORE).get(SHEETS_CACHE_IDB_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function idbSetSheetsCache(value) {
    const db = await openSheetsCacheIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(SHEETS_CACHE_IDB_STORE, "readwrite");
        tx.objectStore(SHEETS_CACHE_IDB_STORE).put(value, SHEETS_CACHE_IDB_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_err) {
        resolve(false);
      }
    });
  }

  async function idbDeleteSheetsCache() {
    const db = await openSheetsCacheIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(SHEETS_CACHE_IDB_STORE, "readwrite");
        tx.objectStore(SHEETS_CACHE_IDB_STORE).delete(SHEETS_CACHE_IDB_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_err) {
        resolve(false);
      }
    });
  }

  function hydrateValidatedSheetsCache(parsed, expectedVersionMeta = null) {
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.schemaVersion !== CACHE_SCHEMA_VERSION ||
      !Array.isArray(parsed.categories)
    ) {
      return null;
    }
    const storedManifestVer = String(parsed.manifestVersion || "").trim();
    const storedBankVer = Number.isFinite(Number(parsed.bankVersion)) ? Math.floor(Number(parsed.bankVersion)) : 0;
    // رفض أي كاش قديم لا يحمل رقم إصدار manifestVersion أو لا يطابق الإصدار المطلوب
    if (!storedManifestVer) {
      return null;
    }
    if (expectedVersionMeta && typeof expectedVersionMeta === "object") {
      const expManifestVer = String(expectedVersionMeta.manifestVersion || "").trim();
      const expBankVer = Number.isFinite(Number(expectedVersionMeta.bankVersion))
        ? Math.floor(Number(expectedVersionMeta.bankVersion))
        : 0;
      if (expManifestVer && storedManifestVer !== expManifestVer) {
        return null;
      }
      if (expBankVer > 0 && storedBankVer !== expBankVer) {
        return null;
      }
    }
    const syncedAt = Number(parsed.syncedAt);
    const revalidated = sanitizeCategoriesTree(parsed.categories, {
      allowLegacyLocalVisuals: false
    });
    return {
      syncedAt: Number.isFinite(syncedAt) && syncedAt > 0 ? syncedAt : null,
      manifestVersion: storedManifestVer,
      bankVersion: storedBankVer,
      categories: revalidated.categories,
      diagnostics: parsed.diagnostics && typeof parsed.diagnostics === "object"
        ? {
            totalRawRows: Number(parsed.diagnostics.totalRawRows) || 0,
            validQuestionsCount: Number(parsed.diagnostics.validQuestionsCount) || revalidated.diagnostics.validQuestionsCount,
            cleanedRowsCount: Number(parsed.diagnostics.cleanedRowsCount) || 0,
            rejectedRowsCount: Number(parsed.diagnostics.rejectedRowsCount) || 0,
            duplicateCount: Number(parsed.diagnostics.duplicateCount) || 0,
            duplicateIds: Array.isArray(parsed.diagnostics.duplicateIds)
              ? parsed.diagnostics.duplicateIds.slice(0, 50)
              : [],
            source: String(parsed.diagnostics.source || "bundled-json"),
            manifestVersion: storedManifestVer || String(parsed.diagnostics.manifestVersion || "").trim()
          }
        : {
            ...revalidated.diagnostics,
            source: "bundled-json",
            manifestVersion: storedManifestVer
          }
    };
  }

  /**
   * تحميل الكاش المتزامن (يرحّل أي كاش localStorage قديم تلقائياً إلى IndexedDB بعد التحقق من الإصدار)
   */
  function loadCachedSheetsBank(expectedVersionMeta = null) {
    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed._storedInIdb === true) {
        return null;
      }
      const hydrated = hydrateValidatedSheetsCache(parsed, expectedVersionMeta);
      if (!hydrated) {
        // مسح الكاش القديم غير المطابق للإصدار تلقائياً
        try {
          localStorage.removeItem(CACHE_STORAGE_KEY);
        } catch (_rmErr) {}
        return null;
      }
      idbSetSheetsCache(parsed)
        .then((saved) => {
          if (saved) {
            try {
              localStorage.setItem(
                CACHE_STORAGE_KEY,
                JSON.stringify({
                  _storedInIdb: true,
                  schemaVersion: CACHE_SCHEMA_VERSION,
                  manifestVersion: hydrated.manifestVersion,
                  bankVersion: hydrated.bankVersion,
                  syncedAt: hydrated.syncedAt
                })
              );
            } catch (_e) {}
          }
        })
        .catch(() => {});
      return hydrated;
    } catch (_err) {
      return null;
    }
  }

  /**
   * القراءة الموحّدة من IndexedDB (مع التحقق الصارم من version / bankVersion)
   */
  async function loadCachedSheetsBankAsync(expectedVersionMeta = null) {
    if (_pendingSheetsIdbWrite) {
      try {
        await _pendingSheetsIdbWrite;
      } catch (_e) {}
    }
    try {
      const idbParsed = await idbGetSheetsCache();
      if (idbParsed) {
        const hydrated = hydrateValidatedSheetsCache(idbParsed, expectedVersionMeta);
        if (hydrated) return hydrated;
        // حذف الكاش القديم من IndexedDB عند عدم تطابق الإصدار
        idbDeleteSheetsCache().catch(() => {});
        return null;
      }
    } catch (_err) {}
    return loadCachedSheetsBank(expectedVersionMeta);
  }

  /**
   * حفظ النسخة الصالحة والمنقّاة في IndexedDB مباشرة مع وسم الإصدار (manifestVersion + bankVersion)
   */
  function saveCachedSheetsBank(categories, diagnostics, syncedAt = Date.now(), versionMeta = null) {
    const metaObj = versionMeta && typeof versionMeta === "object" ? versionMeta : {};
    const manifestVersion = String(metaObj.manifestVersion || "").trim();
    const bankVersion = Number.isFinite(Number(metaObj.bankVersion)) ? Math.floor(Number(metaObj.bankVersion)) : 0;
    const payload = {
      schemaVersion: CACHE_SCHEMA_VERSION,
      manifestVersion,
      bankVersion,
      syncedAt,
      categories: Array.isArray(categories) ? categories : [],
      diagnostics: diagnostics
        ? {
            ...diagnostics,
            duplicateIds: Array.isArray(diagnostics.duplicateIds)
              ? diagnostics.duplicateIds.slice(0, 50)
              : []
          }
        : null
    };

    if (typeof indexedDB !== "undefined") {
      _pendingSheetsIdbWrite = idbSetSheetsCache(payload)
        .then((saved) => {
          if (saved) {
            try {
              localStorage.setItem(
                CACHE_STORAGE_KEY,
                JSON.stringify({
                  _storedInIdb: true,
                  schemaVersion: CACHE_SCHEMA_VERSION,
                  manifestVersion,
                  bankVersion,
                  syncedAt
                })
              );
            } catch (_e) {}
          }
          return saved;
        })
        .catch(() => false);
      return true;
    }

    try {
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function clearCachedSheetsBank() {
    idbDeleteSheetsCache().catch(() => {});
    try {
      localStorage.removeItem(CACHE_STORAGE_KEY);
      return true;
    } catch (_err) {
      return false;
    }
  }

  window.SeenJeemSheetSanitizer = {
    APPROVED_VISUAL_TYPES,
    VALID_POINTS,
    parseCSV,
    extractYouTubeVideoId,
    sanitizeZoomOrigin,
    sanitizeShowPlus,
    sanitizeBoundedNumber,
    sanitizeQuestionRow,
    sanitizeCategoryRow,
    sanitizeCategoriesTree,
    sanitizeSheetsCsvToCategories,
    loadCachedSheetsBank,
    loadCachedSheetsBankAsync,
    saveCachedSheetsBank,
    clearCachedSheetsBank
  };
})();
