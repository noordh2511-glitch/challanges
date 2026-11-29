/**
 * المكوّن والمنسّق الموحّد للصور (SmartImage — منصة الميدان)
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

  function resolveMappedVisualAsset(rawPath) {
    try {
      var map = typeof window !== "undefined" ? window.SEEN_JEEM_VISUAL_IMAGE_MAP : null;
      if (!map || typeof map !== "object") return "";
      if (typeof map[rawPath] === "string" && map[rawPath]) return map[rawPath];
      var stripped = rawPath.replace(/^(\.\/|\/)+/, "");
      if (stripped) {
        if (typeof map["/" + stripped] === "string" && map["/" + stripped]) return map["/" + stripped];
        if (typeof map[stripped] === "string" && map[stripped]) return map[stripped];
      }
    } catch (_err) {}
    return "";
  }

  function normalizeUrl(rawPath) {
    if (typeof rawPath !== "string") return "";
    var p = rawPath.trim();
    if (!p) return "";

    // استبدال أي مسار صورة مفقود (/assets/sh16-...) بالصورة المحلية الموثّقة تلقائياً
    var mapped = resolveMappedVisualAsset(p);
    if (mapped) {
      p = mapped;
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
      return p;
    }

    // توحيد المسارات المحلية لتبدأ بـ /images/... أو /src/... على HTTP/HTTPS
    var stripped = p.replace(/^(\.\/|\/)+/, "");
    if (!stripped) return "";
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
    buildProxyUrl: buildProxyUrl,
    addRetryParam: addRetryParam,
    applyImageProps: applyImageProps,
    logBrokenImage: logBrokenImage,
    createSmartImage: createSmartImage
  };

  window.AlMaidanSmartImage = api;
  window.SmartImage = api;
})();
