/**
 * المكوّن والمنسّق الموحّد للصور (SmartImage — منصة تعليلة)
 * - يضبط تلقائياً referrerPolicy="no-referrer" و loading="eager" على جميع عناصر <img> لتجاوز حظر الروابط الخارجية
 * - ينظّف الروابط ويزيل المسافات الزائدة ويحوّل روابط Google Drive (file/d/ID, open?id=ID, uc?id=ID, thumbnail?id=ID)
 *   تلقائياً إلى رابط العرض المباشر: https://lh3.googleusercontent.com/d/ID
 * - يوحّد مسارات الصور المحلية لتبدأ بـ /images/... على الويب (مع توافق file://)
 * - يعرض Placeholder واضحاً مع زر «إعادة المحاولة» ويسجّل الرابط المعطل في الـ Console بدلاً من أيقونة الصورة المكسورة
 */
(function () {
  "use strict";

  var IMAGE_EXT_RE = /\.(webp|png|jpe?g|gif|svg|avif|bmp|ico)(\?|#|$)/i;

  function extractGoogleDriveId(url) {
    if (typeof url !== "string") return "";
    var t = url.trim();
    if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(t)) return "";
    var m1 = t.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1 && m1[1]) return m1[1];
    var m2 = t.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m2 && m2[1]) return m2[1];
    var m3 = t.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m3 && m3[1]) return m3[1];
    return "";
  }

  function isFileProtocol() {
    try {
      return typeof window !== "undefined" && window.location && window.location.protocol === "file:";
    } catch (_err) {
      return false;
    }
  }

  var VISUAL_IMAGE_TYPES = {
    blur: true,
    zoom: true,
    memory: true,
    "multi-image": true,
    "spot-diff": true,
    differences: true,
    invert: true,
    silhouette: true
  };

  function getVerifiedManifestLookup() {
    var verifiedSet = null;
    var verifiedList = null;
    try {
      if (typeof window !== "undefined") {
        if (window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS && typeof window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS.has === "function") {
          verifiedSet = window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS;
        }
        if (Array.isArray(window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS_LIST)) {
          verifiedList = window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS_LIST;
        }
      }
    } catch (_err) {}
    return { verifiedSet: verifiedSet, verifiedList: verifiedList };
  }

  function hasExactVerifiedPath(lookup, candidateKey) {
    if (!candidateKey) return false;
    if (lookup.verifiedSet) return lookup.verifiedSet.has(candidateKey);
    if (lookup.verifiedList) return lookup.verifiedList.indexOf(candidateKey) !== -1;
    return false;
  }

  function resolveVerifiedLocalPath(rawPath) {
    if (typeof rawPath !== "string") return "";
    var p = rawPath.trim();
    if (!p || /^(data:|blob:|file:)/i.test(p)) return "";
    // دعم الروابط المطلقة لنفس النطاق (window.location.origin + "/images/...") لفحصها مقابل الـ Manifest
    if (/^https?:\/\//i.test(p)) {
      try {
        if (typeof window !== "undefined" && window.location && window.location.origin && window.location.origin !== "null") {
          var parsed = new URL(p);
          if (parsed.origin === window.location.origin) {
            p = parsed.pathname || "";
          } else {
            return "";
          }
        } else {
          return "";
        }
      } catch (_e) {
        return "";
      }
    }
    var cleanNoQuery = p.split("?")[0].split("#")[0];
    var key = "/" + cleanNoQuery.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").replace(/\/{2,}/g, "/");
    var lookup = getVerifiedManifestLookup();
    if (!lookup.verifiedSet && !lookup.verifiedList) {
      // إذا لم تُحمَّل القائمة المرجعية بعد، نرفض مسارات /assets/ غير الموجودة ونسمح فقط بالمسارات المحلية الأساسية
      return !/^\/assets\//i.test(key) ? key : "";
    }
    if (hasExactVerifiedPath(lookup, key)) return key;
    if (/^\/assets\/visuals\//i.test(key)) {
      var altKey = "/src" + key;
      if (hasExactVerifiedPath(lookup, altKey)) return altKey;
    }
    return "";
  }

  function isVerifiedLocalAsset(rawPath) {
    return Boolean(resolveVerifiedLocalPath(rawPath));
  }

  function isVerifiedImageUrl(rawPath) {
    var clean = normalizeUrl(rawPath);
    if (!clean) return false;
    if (/^(data:image\/|blob:)/i.test(clean)) return true;
    if (/^https?:\/\//i.test(clean)) {
      // إذا كان الرابط المطلق يشير لنفس النطاق (origin) نتحقق من وجوده فعلياً في الأصول المحلية
      try {
        if (typeof window !== "undefined" && window.location && window.location.origin && window.location.origin !== "null") {
          var parsed = new URL(clean);
          if (parsed.origin === window.location.origin) {
            return isVerifiedLocalAsset(parsed.pathname);
          }
        }
      } catch (_e) {}
      return true;
    }
    return isVerifiedLocalAsset(clean);
  }

  function extractRawImageValue(entry) {
    if (typeof entry === "string") return entry.trim();
    if (entry && typeof entry === "object") {
      if (entry.media && typeof entry.media === "object") {
        var nested = String(entry.media.url || entry.media.src || entry.media.image || "").trim();
        if (nested) return nested;
      }
      return String(entry.url || entry.src || entry.image || entry.imageUrl || entry.img || entry.mediaUrl || entry.photo || "").trim();
    }
    return "";
  }

  function toOrderedArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      return Object.keys(raw)
        .sort(function (a, b) {
          return Number(a) - Number(b);
        })
        .map(function (k) {
          return raw[k];
        });
    }
    return [];
  }

  function extractQuestionImages(question) {
    if (!question || typeof question !== "object") return [];
    var results = [];
    var seen = {};
    function pushImg(rawVal, label) {
      var rawStr = extractRawImageValue(rawVal);
      if (!rawStr) return;
      var normalized = normalizeUrl(rawStr);
      if (!normalized || seen[normalized]) return;
      seen[normalized] = true;
      results.push({ url: normalized, label: String(label || "").trim() });
    }

    // 1) مصفوفة images (تدعم نصوصاً أو كائنات أو خريطة Firebase رقمية أو سلسلة مفصولة بـ |)
    var multiSource = question.images;
    if (typeof multiSource === "string" && multiSource.trim()) {
      var parts = multiSource.split("|");
      for (var p = 0; p < parts.length; p++) {
        pushImg(parts[p]);
      }
    } else {
      var imgArr = toOrderedArray(multiSource);
      for (var i = 0; i < imgArr.length; i++) {
        var entry = imgArr[i];
        if (!entry) continue;
        if (typeof entry === "string") {
          pushImg(entry);
        } else if (typeof entry === "object") {
          pushImg(entry, entry.label || entry.title || entry.name || "");
        }
      }
    }

    // 2) الحقول الثنائية البديلة (اربط بين الصورتين / أعلام / مقارنات)
    var pairs = [
      [question.image1, question.image2],
      [question.leftImage, question.rightImage],
      [question.firstImage, question.secondImage]
    ];
    for (var k = 0; k < pairs.length; k++) {
      if (pairs[k][0]) pushImg(pairs[k][0], pairs[k][0] && pairs[k][0].label);
      if (pairs[k][1]) pushImg(pairs[k][1], pairs[k][1] && pairs[k][1].label);
    }

    // 3) حقل items إن كان يحتوي على روابط صور
    var itemsArr = toOrderedArray(question.items);
    for (var m = 0; m < itemsArr.length; m++) {
      var it = itemsArr[m];
      if (!it) continue;
      if (
        typeof it === "string" &&
        (IMAGE_EXT_RE.test(it) || /^(https?:|data:image\/|\/?(?:images|assets|src\/assets)\/)/i.test(it))
      ) {
        pushImg(it);
      } else if (typeof it === "object") {
        var itemUrl = extractRawImageValue(it);
        if (itemUrl) pushImg(itemUrl, it.label || it.title || it.name || "");
      }
    }

    // 4) حقول الصورة المفردة (بما فيها questionImage, image, imageUrl, img, media.url, mediaUrl, photo)
    if (results.length === 0) {
      var singleCandidates = [
        question.questionImage,
        question.image,
        question.imageUrl,
        question.img,
        question.media && typeof question.media === "object" ? question.media.url || question.media.src || question.media.image : "",
        question.mediaUrl,
        question.photo
      ];
      for (var s = 0; s < singleCandidates.length; s++) {
        if (singleCandidates[s]) {
          pushImg(singleCandidates[s]);
          if (results.length > 0) break;
        }
      }
    }

    return results;
  }

  function extractAnswerImage(question) {
    if (!question || typeof question !== "object") return "";
    var raw = extractRawImageValue(question.answerImage);
    if (!raw) return "";
    return normalizeUrl(raw);
  }

  function collectQuestionRawImages(question) {
    if (!question || typeof question !== "object") return [];
    var raw = [];
    var seen = {};
    function pushRaw(val) {
      var s = extractRawImageValue(val);
      if (!s || seen[s]) return;
      seen[s] = true;
      raw.push(s);
    }

    var multiSource = question.images;
    if (Array.isArray(multiSource)) {
      for (var i = 0; i < multiSource.length; i++) {
        pushRaw(multiSource[i]);
      }
    } else if (typeof multiSource === "string" && multiSource.trim()) {
      var parts = multiSource.split("|");
      for (var j = 0; j < parts.length; j++) {
        pushRaw(parts[j]);
      }
    } else if (multiSource && typeof multiSource === "object") {
      var ordered = toOrderedArray(multiSource);
      for (var o = 0; o < ordered.length; o++) {
        pushRaw(ordered[o]);
      }
    }

    pushRaw(question.questionImage);
    pushRaw(question.image);
    pushRaw(question.imageUrl);
    pushRaw(question.img);
    if (question.media && typeof question.media === "object") {
      pushRaw(question.media.url || question.media.src || question.media.image);
    }
    pushRaw(question.mediaUrl);
    pushRaw(question.photo);
    pushRaw(question.image1);
    pushRaw(question.image2);
    pushRaw(question.leftImage);
    pushRaw(question.rightImage);
    pushRaw(question.firstImage);
    pushRaw(question.secondImage);

    var ansImg = extractRawImageValue(question.answerImage);
    if (ansImg && (/^https?:\/\//i.test(ansImg) || ansImg.includes("/") || IMAGE_EXT_RE.test(ansImg))) {
      pushRaw(ansImg);
    }
    return raw;
  }

  function getQuestionRequiredImages(question) {
    var rawList = collectQuestionRawImages(question);
    var out = [];
    var seen = {};
    for (var i = 0; i < rawList.length; i++) {
      var norm = normalizeUrl(rawList[i]);
      if (norm && !seen[norm]) {
        seen[norm] = true;
        out.push(norm);
      }
    }
    return out;
  }

  function isQuestionVisualAssetReady(question) {
    if (!question || typeof question !== "object") return false;
    var vt = typeof question.visualType === "string" ? question.visualType.trim().toLowerCase() : "normal";
    if (vt === "audio") return true;

    var isMulti = vt === "multi-image" || vt === "spot-diff";
    var isVisualType = Boolean(VISUAL_IMAGE_TYPES[vt]);
    var rawImgs = collectQuestionRawImages(question);

    // سؤال نصي عادي بدون أي صور -> صالح دائماً
    if (!isVisualType && rawImgs.length === 0) {
      return true;
    }

    var reqImgs = getQuestionRequiredImages(question);
    if (isMulti && reqImgs.length < 2) return false;
    if (!isMulti && reqImgs.length < 1) return false;

    for (var i = 0; i < reqImgs.length; i++) {
      if (!isVerifiedImageUrl(reqImgs[i])) return false;
    }
    return true;
  }

  function getQuestionImageKeys(question) {
    var imgs = getQuestionRequiredImages(question);
    var keys = [];
    var seen = {};
    for (var i = 0; i < imgs.length; i++) {
      var k = String(imgs[i] || "").trim().toLowerCase();
      if (k && !seen[k]) {
        seen[k] = true;
        keys.push(k);
      }
    }
    return keys;
  }

  function normalizeUrl(rawPath) {
    var input = typeof rawPath === "string" ? rawPath : extractRawImageValue(rawPath);
    if (typeof input !== "string") return "";
    var p = input.trim();
    if (!p) return "";

    // دعم الروابط بدون بروتوكول //example.com/...
    if (p.indexOf("//") === 0) {
      p = "https:" + p;
    }

    // رفض النصوص العربية العادية التي لا تمثّل رابطاً أو مسار ملف صورة
    if (!/^(https?:|data:|blob:|file:)/i.test(p) && !p.includes("/") && !IMAGE_EXT_RE.test(p)) {
      return "";
    }

    if (/^(data:|blob:|file:)/i.test(p)) return p;

    // تحويل جميع صيغ روابط Google Drive إلى رابط عرض مباشر موثوق
    if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(p)) {
      var fileId = extractGoogleDriveId(p);
      if (fileId) {
        return "https://lh3.googleusercontent.com/d/" + fileId;
      }
      return p;
    }

    if (/^https?:\/\//i.test(p)) {
      // إزالة التكرار العرضي للسلاش بعد النطاق بدون المساس بالبروتوكول أو بارامترات الاستعلام
      return p.replace(/^(https?:\/\/[^/?#]+)(\/\/+)/i, "$1/");
    }

    // توحيد المسارات المحلية نسبةً إلى جذر النطاق (تبدأ دائماً بـ / مثل /images/... و /assets/... حتى لا تنكسر على /tv أو أي مسار فرعي)
    var stripped = p
      .replace(/\\/g, "/")
      .replace(/^(\.\/|\/)+/, "")
      .replace(/\/{2,}/g, "/");
    if (!stripped) return "";
    if (/^assets\/visuals\//i.test(stripped)) {
      var lookup = getVerifiedManifestLookup();
      var directKey = "/" + stripped;
      var srcAltKey = "/src/" + stripped;
      if (
        (!lookup.verifiedSet && !lookup.verifiedList) ||
        (!hasExactVerifiedPath(lookup, directKey) && hasExactVerifiedPath(lookup, srcAltKey))
      ) {
        stripped = "src/" + stripped;
      }
    }
    if (isFileProtocol()) return stripped;
    var rootedPath = "/" + stripped;
    try {
      if (typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol) && window.location.origin && window.location.origin !== "null") {
        // التحقق عبر URL نسبةً إلى window.location.origin لضمان مسار جذري صحيح يبدأ بـ /
        var resolved = new URL(rootedPath, window.location.origin);
        return resolved.pathname + resolved.search + resolved.hash;
      }
    } catch (_e) {}
    return rootedPath;
  }

  var DEFAULT_MEMORY_PREVIEW_SECONDS = 15;
  var MIN_CUSTOM_MEMORY_SECONDS = 12;
  var MAX_CUSTOM_MEMORY_SECONDS = 60;

  var MEMORY_CATEGORY_IDS = {
    "sh16-mem-scene": true,
    "sh16-mem-logo": true,
    "sh5-flags-mem": true,
    "memory-images": true
  };

  var VISUAL_IDENTIFICATION_PROMPTS = {
    "sh16-zoom-ani": "تعرّف على الحيوان الظاهر في الصورة المُقرّبة؟",
    "sh16-zoom-brand": "تعرّف على العلامة التجارية الظاهرة في الصورة المُقرّبة؟",
    "sh16-zoom-car": "تعرّف على السيارة أو الشركة من هذه التفصيلة المُقرّبة؟",
    "sh16-zoom-cur": "تعرّف على العملة الورقية الظاهرة في الصورة المُقرّبة؟",
    "sh16-zoom-food": "تعرّف على الأكلة أو الفاكهة الظاهرة في الصورة المُقرّبة؟",
    "sh16-zoom-land": "تعرّف على المعلم الأثري الظاهر في الصورة المُقرّبة؟",
    "sh16-zoom-obj": "تعرّف على الأداة أو الجهاز الظاهر في الصورة المُقرّبة؟",
    "sh5-flags-zoom": "تعرّف على الدولة من هذا الجزء المُقرّب من علمها؟",
    "extreme-zoom": "تعرّف على الشيء الظاهر في هذه اللقطة المُقرّبة؟",
    "sh16-blur-brand": "تعرّف على الشركة صاحبة هذا الشعار المموّه؟",
    "sh16-blur-car": "تعرّف على شركة السيارات صاحبة هذا الشعار المموّه؟",
    "sh16-blur-cart": "تعرّف على الشخصية الكرتونية الظاهرة خلف التمويه؟",
    "sh16-blur-celeb": "تعرّف على الشخصية المشهورة الظاهرة خلف التمويه؟",
    "sh16-blur-club": "تعرّف على نادي كرة القدم صاحب هذا الشعار المموّه؟",
    "sh16-blur-land": "تعرّف على المعلم السياحي الظاهر خلف التمويه؟",
    "sh16-blur-movie": "تعرّف على الفيلم صاحب هذا البوستر المموّه؟",
    "sh5-flags-blur": "ما هي الدولة صاحبة هذا العلم المموّه؟",
    "blur-images": "تعرّف على ما يظهر في هذه الصورة المغبّشة؟",
    "sh16-jersey": "تعرّف على النادي صاحب هذا القميص؟",
    "sh16-map-shape": "تعرّف على الدولة من خريطتها الصمّاء؟",
    "sh16-signs": "ما معنى إشارة المرور الظاهرة في الصورة؟",
    "sh16-link-word": "ادمج الصورتين معاً: ما الكلمة أو الشيء الناتج؟",
    "sh16-link-3pic": "اكتشف الرابط المشترك بين الصور الثلاث؟"
  };

  var VISUAL_TYPE_CLEAN_PROMPTS = {
    blur: "تعرّف على ما يظهر في هذه الصورة المغبّشة؟",
    zoom: "تعرّف على ما يظهر في الصورة المُقرّبة؟",
    silhouette: "تعرّف على ما يظهر في هذا الظل؟",
    invert: "تعرّف على ما يظهر في الصورة بعد عكس ألوانها؟"
  };

  function resolveCategoryIdFromArgs(question, catMetaOrId) {
    var raw = "";
    if (typeof catMetaOrId === "string") {
      raw = catMetaOrId;
    } else if (catMetaOrId && typeof catMetaOrId === "object") {
      raw = catMetaOrId.categoryId || catMetaOrId.id || "";
    }
    if (!raw && question && typeof question === "object") {
      raw = question._sourceCategoryId || question.categoryId || "";
    }
    return String(raw || "").trim().toLowerCase();
  }

  function resolveCategoryNameFromArgs(question, catMetaOrId) {
    var raw = "";
    if (catMetaOrId && typeof catMetaOrId === "object") {
      raw = catMetaOrId.categoryName || catMetaOrId.name || "";
    }
    if (!raw && question && typeof question === "object") {
      raw = question._sourceCategoryName || question.categoryName || "";
    }
    return String(raw || "").trim();
  }

  function isMemoryQuestion(question, catMetaOrId) {
    if (!question || typeof question !== "object") return false;
    var vt = String(question.visualType || question.type || "normal").trim().toLowerCase();
    if (vt === "memory") return true;
    var catId = resolveCategoryIdFromArgs(question, catMetaOrId);
    if (catId && MEMORY_CATEGORY_IDS[catId]) return true;
    var catName = resolveCategoryNameFromArgs(question, catMetaOrId);
    if (catName && /ذاكرة\s+(?:الصورة|الشعارات|الأعلام|المشهد)/.test(catName)) return true;
    return false;
  }

  function resolveMemoryPreviewSeconds(question) {
    var raw = Number(question && (question.memorySeconds || question.memoryPreviewDurationSec || question.previewSeconds));
    if (Number.isFinite(raw) && raw >= MIN_CUSTOM_MEMORY_SECONDS) {
      return Math.min(MAX_CUSTOM_MEMORY_SECONDS, Math.round(raw));
    }
    return DEFAULT_MEMORY_PREVIEW_SECONDS;
  }

  function isNeutralImageLabel(lbl) {
    var t = String(lbl || "").trim();
    if (!t) return true;
    return /^(?:الصورة\s*(?:\d+|[أابجدهـ])|صورة\s*\d+)$/i.test(t);
  }

  function normalizeHintCompare(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, " ")
      .toLowerCase()
      .trim();
  }

  function stripRedundantVisualPrefix(text) {
    return String(text || "")
      .replace(
        /^(?:زوم\s+على\s+[^:：]{2,40}|احزر\s+[^:：]{2,45}|تحدي\s+الصور|صورة\s+مغب[ّ]?شة|اربط\s+الصور(?:تين)?\s+لتكوين\s+الكلمة\s+المرك[ّ]?بة|اكتشف\s+الرابط\s+بين\s+\d+\s+صور|اختبار\s+الذاكرة(?:\s+البصرية)?(?:\s*\([^)]*\))?)\s*[:：]\s*/i,
        ""
      )
      .trim();
  }

  function isGenericNonSpoilerVisualPrompt(text) {
    var t = String(text || "").trim();
    if (!t) return true;
    var keys = Object.keys(VISUAL_IDENTIFICATION_PROMPTS);
    for (var i = 0; i < keys.length; i++) {
      if (t === VISUAL_IDENTIFICATION_PROMPTS[keys[i]]) return true;
    }
    var vtKeys = Object.keys(VISUAL_TYPE_CLEAN_PROMPTS);
    for (var j = 0; j < vtKeys.length; j++) {
      if (t === VISUAL_TYPE_CLEAN_PROMPTS[vtKeys[j]]) return true;
    }
    if (/^(?:من\s+هذه\s+اللقطة\s+المُ?قر[ّ]?بة|تعر[ّ]?ف\s+على|ما\s+(?:اسم|معنى|هي|هو)|ادمج\s+الصور|اربط\s+الصور|اكتشف\s+الرابط|دق[ّ]?ق\s+في\s+هذا\s+الجزء)/.test(t) && t.length <= 72) {
      if (!/(?:لون|شكل|يظهر\s+في\s+التقريب|تظهر\s+في\s+التقريب|صاحب(?:ة)?\s+هذ[اه]\s+ال(?:شعار|بوستر|صورة|نجمة|قوس)|مكو[ّ]?ن|خطوط|بقع|فراء|ريش|تاج|نجمة|شعارها|حذاء|شريط|ثماني|مثلث|دائري|رمادي|أحمر|أزرق|أخضر|أصفر|أبيض|أسود|ذهبي|فضي|وردي|بني|برتقالي)/.test(t)) {
        return true;
      }
    }
    return false;
  }

  function looksLikeDescriptiveVisualSpoiler(text, vt) {
    var t = String(text || "").trim();
    if (!t || isGenericNonSpoilerVisualPrompt(t)) return false;
    if (/^(?:زوم\s+على|احزر\s+النادي|احزر\s+الدولة|احزر\s+إشارة)/.test(t) && t.length > 52) return true;
    if (/(?:يظهر\s+في\s+التقريب|تظهر\s+في\s+التقريب|في\s+هذه\s+اللقطة\s+المقر[ّ]?بة\s+يظهر|تبدو\s+في\s+اللقطة\s+المقر[ّ]?بة|يظهر\s+خلف\s+التغبيش|خلف\s+التغبيش\s+تبدو|يظهر\s+ظل\s+|بعد\s+عكس\s+ألوانه\s+ب|صاحبة\s+هذا\s+الشعار\s+الممو[ّ]?ه|صاحب\s+هذا\s+الشعار\s+الممو[ّ]?ه|صاحب\s+هذا\s+البوستر\s+الممو[ّ]?ه|صاحبة\s+هذه\s+الصورة\s+الممو[ّ]?هة|تظهر\s+خريطتها\s+الصم[ّ]?اء|تبدو\s+خريطتها\s+الصم[ّ]?اء|إشارة\s+(?:مرور|تحذيرية)|قميص\s+(?:أبيض|أحمر|أزرق|أصفر|أسود|أخضر|مخطط|بلون))/.test(t)) {
      return true;
    }
    if ((vt === "blur" || vt === "zoom" || vt === "silhouette" || vt === "invert") && t.length > 68) {
      return true;
    }
    return false;
  }

  /**
   * إزالة أي كابشن/وصف تلميحي للصور من نص السؤال في تحديات الصور (جميع فئات «تحديات بصرية وصور»)
   * ونقله إلى التلميح (Hint) ليظهر فقط عند الضغط على «كشف التلميح»
   * مع الحفاظ الكامل على السؤال الفعلي عن التفاصيل في فئات الذاكرة وفئات الربط الثقافي.
   */
  function splitVisualQuestionCaption(question, catMetaOrId) {
    if (!question || typeof question !== "object") {
      return { cleanQuestion: "", captionHint: "", mergedHint: "", hasExtractedCaption: false };
    }
    var origQ = String(question.question || question.questionText || "").trim();
    var origHint = String(question.hint || question.hintText || "").trim();
    var vt = String(question.visualType || question.type || "normal").trim().toLowerCase();
    var catId = resolveCategoryIdFromArgs(question, catMetaOrId);
    var rawImgs = collectQuestionRawImages(question);
    var hasImages =
      Boolean(VISUAL_IMAGE_TYPES[vt]) ||
      rawImgs.length > 0;

    if (!hasImages) {
      return {
        cleanQuestion: origQ,
        captionHint: "",
        mergedHint: origHint,
        hasExtractedCaption: false
      };
    }

    var working = origQ;
    var extractedParts = [];
    var isMemQ = isMemoryQuestion(question, catMetaOrId);

    function pushCaption(txt) {
      var c = String(txt || "").replace(/\s+/g, " ").trim();
      if (!c) return;
      var normC = normalizeHintCompare(c);
      if (!normC) return;
      for (var i = 0; i < extractedParts.length; i++) {
        var existingNorm = normalizeHintCompare(extractedParts[i]);
        if (existingNorm === normC || existingNorm.indexOf(normC) !== -1) return;
      }
      extractedParts.push(c);
    }

    // 0) حماية خاصة لأسئلة «اختبار الذاكرة»: الاحتفاظ بالسؤال الفعلي وإزالة أي كابشن/وصف مشهد يسرّب الإجابة فقط
    if (isMemQ) {
      // إزالة جمل مثل: «اختبار الذاكرة البصرية (10 ثوانٍ): تأمّل مشهد مائدة الإفطار (سلة خبز، 4 بيضات...). كم عدد البيضات...؟»
      var memSceneSpoilerMatch = working.match(
        /^(?:اختبار\s+الذاكرة(?:\s+البصرية)?(?:\s*\([^)]*\))?\s*[:：]\s*)?تأم[ّ]?ل\s+مشهد\s+([^.؟?]+(?:\([^)]*\))?)\s*[.،!]\s*(.+)$/
      );
      if (memSceneSpoilerMatch && memSceneSpoilerMatch[2]) {
        working = memSceneSpoilerMatch[2].trim();
      } else {
        // إزالة الكابشن بين قوسين من نوع (مشهد ...) أو (صورة ...) مع الحفاظ على سؤال التفصيل
        working = working.replace(/\s*\(((?:مشهد|صورة|لقطة)\s+[^()]{2,140})\)/g, function (_full, inner) {
          pushCaption(inner);
          return "";
        });
      }
    } else if (catId && Object.prototype.hasOwnProperty.call(VISUAL_IDENTIFICATION_PROMPTS, catId)) {
      // 1) جميع فئات التعرّف البصري المباشر ضمن «تحديات بصرية وصور» -> صيغة سؤال قصيرة نظيفة ونقل الوصف للتلميح
      var cleanPrompt = VISUAL_IDENTIFICATION_PROMPTS[catId];
      if (working && working !== cleanPrompt && !isGenericNonSpoilerVisualPrompt(working)) {
        var strippedDesc = stripRedundantVisualPrefix(working);
        if (strippedDesc && strippedDesc !== cleanPrompt && !isGenericNonSpoilerVisualPrompt(strippedDesc)) {
          pushCaption(strippedDesc);
        }
      }
      working = cleanPrompt;
    } else if (catId === "multi-image-connect") {
      // 1-ب) فئة «اربط الصور» (قد تكون صورتين أو 3 صور، وتدعم الأقواس المتداخلة)
      var imgCount = extractQuestionImages(question).length;
      for (var pass = 0; pass < 3; pass++) {
        var nextMulti = working.replace(/\s*\(([^()]{2,180})\)/g, function (_m, inner) {
          pushCaption(inner);
          return "";
        });
        if (nextMulti === working) break;
        working = nextMulti;
      }
      var cleanMulti = working.replace(/\s+([:؟?!،.])/g, "$1").replace(/\s{2,}/g, " ").trim();
      if (!cleanMulti || looksLikeDescriptiveVisualSpoiler(cleanMulti, vt)) {
        if (cleanMulti) pushCaption(stripRedundantVisualPrefix(cleanMulti));
        working = imgCount >= 3
          ? "اربط الصور معاً: ما الكلمة أو المثل الناتج؟"
          : "ادمج الصورتين معاً: ما الكلمة أو الشيء الناتج؟";
      } else {
        working = cleanMulti;
      }
    } else {
      // 2) إزالة الأوصاف بين قوسين التي تصف محتوى الصور مثل (صورة كرة + صورة قدم إنسان) أو (برج إيفل + فرنسا)
      working = working.replace(/\s*\(([^()]{3,160})\)/g, function (fullMatch, inner) {
        var t = String(inner || "").trim();
        var looksLikeImageJoin = /[^\s+()]{2,}\s*\+\s*[^\s+()]{2,}/.test(t);
        var looksLikeImageDesc =
          /^(?:صورة|صورتين|صور|لقطة|مشهد|شعار|علم|أيقونة)\b/.test(t) ||
          /(?:صورة\s+[^+]+|شعار\s+[^+]+)/.test(t);
        if (looksLikeImageJoin || looksLikeImageDesc) {
          pushCaption(t);
          return "";
        }
        return fullMatch;
      });

      // 3) إزالة وصف الصور بعد النقطتين في فئات مثل «اربط الصورتين (الكلمة المركّبة)» و«اكتشف الرابط بين 3 صور»
      var colonPlusMatch = working.match(/^([^:؟?]{4,110}):\s*([^؟?]*\+[^؟?]+?)[.،!\s]*$/);
      if (colonPlusMatch && colonPlusMatch[1] && colonPlusMatch[2]) {
        var prefix = colonPlusMatch[1].trim();
        var spoilerBody = colonPlusMatch[2].trim();
        if (/(?:صور|صورتين|اربط|ادمج|الرابط)/.test(prefix) || /صورة|«/.test(spoilerBody)) {
          pushCaption(spoilerBody);
          if (/الكلمة\s*المرك/.test(prefix)) {
            working = "ادمج الصورتين معاً: ما الكلمة أو الشيء الناتج؟";
          } else if (/الرابط/.test(prefix)) {
            working = "اكتشف الرابط المشترك بين الصور؟";
          } else {
            working = "ادمج الصور معاً: ما الإجابة الناتجة؟";
          }
        }
      }

      // 4) أسئلة التعرّف البصري المختلطة (مثل «تحدي الصور» أو «تحديات بصرية منوعة» عند blur/zoom/silhouette/invert)
      if (
        (vt === "blur" || vt === "zoom" || vt === "silhouette" || vt === "invert") &&
        looksLikeDescriptiveVisualSpoiler(working, vt)
      ) {
        pushCaption(stripRedundantVisualPrefix(working));
        working = VISUAL_TYPE_CLEAN_PROMPTS[vt] || "تعرّف على ما يظهر في الصورة؟";
      }
    }

    // 5) جمع أي كابشن نصي موجود على كائنات الصور (images[].label / caption) لإخفائه فوق الصور ونقله للتلميح
    var imgObjs = extractQuestionImages(question);
    var labelParts = [];
    for (var i = 0; i < imgObjs.length; i++) {
      if (imgObjs[i] && imgObjs[i].label && !isNeutralImageLabel(imgObjs[i].label)) {
        labelParts.push(imgObjs[i].label);
      }
    }
    if (labelParts.length > 0) {
      pushCaption(labelParts.join(" + "));
    }

    // تنظيف الفراغات وعلامات الترقيم بعد الإزالة
    var cleanQuestion = working
      .replace(/\s+([:؟?!،.])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!cleanQuestion) cleanQuestion = origQ;

    var captionHint = extractedParts.length > 0 ? extractedParts.join(" — ") : "";
    var mergedHint = origHint;
    if (captionHint) {
      var normOrigHint = normalizeHintCompare(origHint);
      var normCap = normalizeHintCompare(captionHint);
      if (!origHint) {
        mergedHint = captionHint;
      } else if (normCap && normOrigHint.indexOf(normCap) === -1 && normCap.indexOf(normOrigHint) === -1) {
        mergedHint = captionHint + " • " + origHint;
      } else if (normCap && normCap.indexOf(normOrigHint) !== -1 && captionHint.length > origHint.length) {
        mergedHint = captionHint;
      }
    }

    return {
      cleanQuestion: cleanQuestion,
      captionHint: captionHint,
      mergedHint: mergedHint,
      hasExtractedCaption: extractedParts.length > 0
    };
  }

  function addRetryParam(url, attempt) {
    if (!url || !attempt || attempt <= 0) return url;
    if (/^(data:|blob:|file:)/i.test(url)) return url;
    var sep = url.includes("?") ? "&" : "?";
    return url + sep + "_retry=" + attempt + "_" + Date.now();
  }

  function isExternalHttpUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url.trim());
  }

  function buildProxyUrl(cleanedUrl) {
    if (!isExternalHttpUrl(cleanedUrl)) return "";
    if (/^https?:\/\/wsrv\.nl\//i.test(cleanedUrl)) return "";
    return "https://wsrv.nl/?url=" + encodeURIComponent(cleanedUrl) + "&output=webp";
  }

  function applyImageProps(imgEl, opts) {
    if (!imgEl) return imgEl;
    var o = opts && typeof opts === "object" ? opts : {};
    try {
      imgEl.referrerPolicy = "no-referrer";
      imgEl.setAttribute("referrerpolicy", "no-referrer");
      // عدم وضع crossorigin="anonymous" إلا عند الحاجة الفعلية حتى لا تنكسر الصور الخارجية التي لا ترسل ترويسات CORS
      if (o.crossOrigin) {
        imgEl.setAttribute("crossorigin", String(o.crossOrigin));
      } else {
        imgEl.removeAttribute("crossorigin");
      }
      imgEl.loading = o.loading || "eager";
      imgEl.decoding = o.decoding || "async";
    } catch (_err) {}
    return imgEl;
  }

  function logBrokenImage(url, context) {
    try {
      console.warn("[TaaleelahImage] تعذّر تحميل الصورة:", url || "(empty)", context ? "(" + context + ")" : "");
    } catch (_err) {}
  }

  function attachRetryAndFallback(imgEl, opts) {
    if (!imgEl || imgEl.dataset.smartRetryBound === "1") return;
    imgEl.dataset.smartRetryBound = "1";
    var o = opts && typeof opts === "object" ? opts : {};
    applyImageProps(imgEl, o);

    var origSrc = imgEl.getAttribute("data-orig-src") || imgEl.getAttribute("src") || "";
    if (origSrc) imgEl.setAttribute("data-orig-src", origSrc);

    var handleError = function () {
      var failedSrc = imgEl.currentSrc || imgEl.getAttribute("src") || origSrc;
      var retried = imgEl.dataset.smartRetried === "1";

      if (!retried && origSrc && !/^(data:|blob:)/i.test(origSrc)) {
        imgEl.dataset.smartRetried = "1";
        try {
          console.warn("[TaaleelahImage] محاولة إعادة تحميل تلقائية للصورة:", origSrc, o.context ? "(" + o.context + ")" : "");
        } catch (_e) {}

        var nextUrl = "";
        if (isExternalHttpUrl(origSrc)) {
          nextUrl = buildProxyUrl(origSrc) || addRetryParam(origSrc, 1);
        } else if (/^\/assets\//i.test(origSrc) && !/^\/src\/assets\//i.test(origSrc)) {
          nextUrl = "/src" + origSrc;
        } else {
          nextUrl = addRetryParam(origSrc, 1);
        }
        if (nextUrl && nextUrl !== failedSrc) {
          imgEl.src = nextUrl;
          return;
        }
      }

      logBrokenImage(origSrc || failedSrc, o.context || "ImageRetry");
      if (typeof o.onFallback === "function") {
        o.onFallback(imgEl, origSrc || failedSrc);
      }
    };

    imgEl.addEventListener("error", handleError);
    if (imgEl.complete && imgEl.naturalWidth === 0 && origSrc) {
      handleError();
    }
  }

  /**
   * إنشاء حاوية صورة ذكية كاملة (مع بروكسي wsrv.nl تلقائي عند أول فشل + Placeholder + زر إعادة المحاولة)
   */
  function createSmartImage(options) {
    var opts = options && typeof options === "object" ? options : {};
    var cleanSrc = normalizeUrl(opts.src || "");
    var proxySrc = buildProxyUrl(cleanSrc);
    var wrap = document.createElement("div");
    wrap.className = "smart-img-wrap" + (opts.containerClassName ? " " + opts.containerClassName : "");

    var img = document.createElement("img");
    img.className = "smart-img-el" + (opts.className ? " " + opts.className : "");
    img.alt = opts.alt || "صورة";
    img.draggable = false;
    applyImageProps(img, opts);

    var placeholder = document.createElement("div");
    placeholder.className = "smart-img-placeholder";
    placeholder.hidden = true;
    placeholder.setAttribute("role", "alert");
    placeholder.innerHTML =
      '<div class="smart-img-ph-icon" aria-hidden="true">🖼️</div>' +
      '<div class="smart-img-ph-title">تعذّر تحميل الصورة حالياً</div>' +
      '<button type="button" class="btn btn-primary btn-xs smart-img-retry-btn">🔄 إعادة المحاولة</button>';

    var retryBtn = placeholder.querySelector(".smart-img-retry-btn");
    var attempt = 0;
    var usedProxy = false;

    function loadNow(retryNum) {
      if (!cleanSrc) {
        img.hidden = true;
        placeholder.hidden = false;
        logBrokenImage(opts.src || "", opts.context || "SmartImage");
        return;
      }
      usedProxy = false;
      wrap.classList.add("is-loading");
      wrap.classList.remove("has-error");
      placeholder.hidden = true;
      img.hidden = false;
      img.src = addRetryParam(cleanSrc, retryNum);
    }

    img.onload = function () {
      wrap.classList.remove("is-loading", "has-error");
      placeholder.hidden = true;
      img.hidden = false;
      if (typeof opts.onLoaded === "function") opts.onLoaded(img);
    };

    img.onerror = function () {
      // المحاولة الأولى فشلت -> إعادة المحاولة تلقائياً عبر بروكسي wsrv.nl قبل عرض رسالة الخطأ
      if (!usedProxy && proxySrc) {
        usedProxy = true;
        img.src = addRetryParam(proxySrc, attempt);
        return;
      }
      wrap.classList.remove("is-loading");
      wrap.classList.add("has-error");
      img.hidden = true;
      placeholder.hidden = false;
      logBrokenImage(cleanSrc || opts.src, opts.context || "SmartImage");
      if (typeof opts.onError === "function") opts.onError(cleanSrc);
    };

    if (retryBtn) {
      retryBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        attempt += 1;
        loadNow(attempt);
      });
    }

    wrap.appendChild(img);
    wrap.appendChild(placeholder);
    loadNow(0);

    return { wrap: wrap, img: img, placeholder: placeholder, retry: function () { attempt += 1; loadNow(attempt); } };
  }

  var api = {
    extractGoogleDriveId: extractGoogleDriveId,
    normalizeUrl: normalizeUrl,
    resolveImageUrl: normalizeUrl,
    extractQuestionImages: extractQuestionImages,
    extractAnswerImage: extractAnswerImage,
    splitVisualQuestionCaption: splitVisualQuestionCaption,
    isMemoryQuestion: isMemoryQuestion,
    resolveMemoryPreviewSeconds: resolveMemoryPreviewSeconds,
    MEMORY_CATEGORY_IDS: MEMORY_CATEGORY_IDS,
    VISUAL_IDENTIFICATION_PROMPTS: VISUAL_IDENTIFICATION_PROMPTS,
    DEFAULT_MEMORY_PREVIEW_SECONDS: DEFAULT_MEMORY_PREVIEW_SECONDS,
    isExternalHttpUrl: isExternalHttpUrl,
    resolveVerifiedLocalPath: resolveVerifiedLocalPath,
    isVerifiedLocalAsset: isVerifiedLocalAsset,
    isVerifiedImageUrl: isVerifiedImageUrl,
    getQuestionRequiredImages: getQuestionRequiredImages,
    isQuestionVisualAssetReady: isQuestionVisualAssetReady,
    getQuestionImageKeys: getQuestionImageKeys,
    buildProxyUrl: buildProxyUrl,
    addRetryParam: addRetryParam,
    applyImageProps: applyImageProps,
    attachRetryAndFallback: attachRetryAndFallback,
    logBrokenImage: logBrokenImage,
    createSmartImage: createSmartImage
  };

  window.AlMaidanSmartImage = api;
  window.SmartImage = api;
})();
