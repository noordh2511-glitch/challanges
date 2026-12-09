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
    if (!p || /^(https?:|data:|blob:|file:)/i.test(p)) return "";
    var key = "/" + p.replace(/^(\.\/|\/)+/, "");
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
    if (/^https?:\/\//i.test(clean)) return true;
    if (/^(data:image\/|blob:)/i.test(clean)) return true;
    return isVerifiedLocalAsset(clean);
  }

  function extractRawImageValue(entry) {
    if (typeof entry === "string") return entry.trim();
    if (entry && typeof entry === "object") {
      return String(entry.url || entry.src || entry.image || "").trim();
    }
    return "";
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
    }

    pushRaw(question.questionImage);
    pushRaw(question.image);
    pushRaw(question.imageUrl);
    pushRaw(question.img);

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
    if (typeof rawPath !== "string") return "";
    var p = rawPath.trim();
    if (!p) return "";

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
      return p;
    }

    // توحيد المسارات المحلية لتبدأ بـ /images/... أو /src/... على HTTP/HTTPS مع حل /assets/visuals/
    var stripped = p.replace(/^(\.\/|\/)+/, "");
    if (!stripped) return "";
    if (/^assets\/visuals\//i.test(stripped)) {
      var lookup = getVerifiedManifestLookup();
      var directKey = "/" + stripped;
      var srcAltKey = "/src/" + stripped;
      if (!hasExactVerifiedPath(lookup, directKey) && hasExactVerifiedPath(lookup, srcAltKey)) {
        stripped = "src/" + stripped;
      }
    }
    return isFileProtocol() ? stripped : "/" + stripped;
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
      imgEl.loading = o.loading || "eager";
      imgEl.decoding = o.decoding || "async";
    } catch (_err) {}
    return imgEl;
  }

  function logBrokenImage(url, context) {
    try {
      console.error("Broken image URL:", url || "(empty)", context ? "(" + context + ")" : "");
    } catch (_err) {}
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
    logBrokenImage: logBrokenImage,
    createSmartImage: createSmartImage
  };

  window.AlMaidanSmartImage = api;
  window.SmartImage = api;
})();
