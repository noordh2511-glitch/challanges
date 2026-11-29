/**
 * طبقة التوافق الشامل مع iOS Safari + معالج الأخطاء العام (Global ErrorBoundary) — منصة الميدان
 * 1) generateId(): بديل آمن بالكامل لـ crypto.randomUUID() يعمل على جميع إصدارات Safari
 * 2) safeStorage: تغليف كامل لـ localStorage و sessionStorage داخل try/catch مع ذاكرة بديلة لوضع التصفح الخاص
 * 3) Unified AudioContext: تفعيل (window.AudioContext || window.webkitAudioContext) حصراً بعد أول تفاعل للمستخدم وداخل try/catch
 * 4) safeOrientation: قراءة آمنة للاتجاه دون الاعتماد على screen.orientation.lock غير المدعوم في iOS Safari
 * 5) Global ErrorBoundary: يمنع الشاشة البيضاء عند أي خطأ غير متوقع ويعرض رسالة عربية واضحة مع التفاصيل التقنية
 */
(function () {
  "use strict";

  /* =========================================================
     1) مولّد معرّفات آمن بديل لـ crypto.randomUUID()
     ========================================================= */
  function generateId(prefix) {
    var cleanPrefix = typeof prefix === "string" && prefix.trim() ? prefix.trim() + "_" : "";
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        var bytes = new Uint8Array(12);
        window.crypto.getRandomValues(bytes);
        var hex = "";
        for (var i = 0; i < bytes.length; i++) {
          var part = bytes[i].toString(16);
          hex += part.length < 2 ? "0" + part : part;
        }
        return cleanPrefix + Date.now().toString(36) + "_" + hex;
      }
    } catch (_err) {}
    return (
      cleanPrefix +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 10) +
      Math.random().toString(36).slice(2, 8)
    );
  }

  /* =========================================================
     2) تغليف آمن لـ localStorage و sessionStorage
     ========================================================= */
  var memoryFallback = {
    local: Object.create(null),
    session: Object.create(null)
  };

  function getNativeStorage(kind) {
    try {
      var st = kind === "session" ? window.sessionStorage : window.localStorage;
      return st || null;
    } catch (_err) {
      return null;
    }
  }

  function safeStorageGet(kind, key, fallback) {
    var defVal = fallback === undefined ? null : fallback;
    try {
      var st = getNativeStorage(kind);
      if (st) {
        var val = st.getItem(key);
        if (val !== null && val !== undefined) return val;
      }
    } catch (_err) {}
    var mem = kind === "session" ? memoryFallback.session : memoryFallback.local;
    return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : defVal;
  }

  function safeStorageSet(kind, key, value) {
    var strVal = String(value);
    var mem = kind === "session" ? memoryFallback.session : memoryFallback.local;
    mem[key] = strVal;
    try {
      var st = getNativeStorage(kind);
      if (st) {
        st.setItem(key, strVal);
        return true;
      }
    } catch (_err) {}
    return false;
  }

  function safeStorageRemove(kind, key) {
    var mem = kind === "session" ? memoryFallback.session : memoryFallback.local;
    delete mem[key];
    try {
      var st = getNativeStorage(kind);
      if (st) st.removeItem(key);
      return true;
    } catch (_err) {
      return false;
    }
  }

  /* =========================================================
     3) دالة موحّدة للصوتيات (Web Audio API) — تُفعّل بعد تفاعل المستخدم فقط
     ========================================================= */
  var sharedAudioCtx = null;
  var userGestureReceived = false;

  function createOrResumeAudioContext() {
    if (!userGestureReceived) return null;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!sharedAudioCtx) {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === "suspended" && typeof sharedAudioCtx.resume === "function") {
        var res = sharedAudioCtx.resume();
        if (res && typeof res.catch === "function") {
          res.catch(function () {});
        }
      }
      return sharedAudioCtx;
    } catch (_err) {
      return null;
    }
  }

  function unlockAudioOnGesture() {
    userGestureReceived = true;
    try {
      var ctx = createOrResumeAudioContext();
      if (ctx && ctx.state !== "closed") {
        // تشغيل عينة صامتة قصيرة لفتح قناة الصوت في iOS Safari فوراً
        var buf = ctx.createBuffer(1, 1, 22050);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        if (typeof src.start === "function") src.start(0);
      }
    } catch (_err) {}
  }

  var gestureEvents = ["touchstart", "touchend", "pointerdown", "click", "keydown"];
  function onFirstUserGesture() {
    unlockAudioOnGesture();
    if (sharedAudioCtx && sharedAudioCtx.state === "running") {
      gestureEvents.forEach(function (ev) {
        try {
          window.removeEventListener(ev, onFirstUserGesture, true);
        } catch (_err) {}
      });
    }
  }

  gestureEvents.forEach(function (ev) {
    try {
      window.addEventListener(ev, onFirstUserGesture, { capture: true, passive: true });
    } catch (_err) {
      try {
        window.addEventListener(ev, onFirstUserGesture, true);
      } catch (_err2) {}
    }
  });

  /* =========================================================
     4) قراءة آمنة للاتجاه (بدون screen.orientation.lock)
     ========================================================= */
  function isPortraitViewport() {
    try {
      if (typeof window.matchMedia === "function") {
        var mq = window.matchMedia("(orientation: portrait)");
        if (mq && typeof mq.matches === "boolean") {
          return mq.matches;
        }
      }
    } catch (_err) {}
    try {
      return window.innerHeight > window.innerWidth;
    } catch (_err2) {
      return false;
    }
  }

  function subscribeMediaQuery(query, listener) {
    try {
      if (typeof window.matchMedia !== "function") return function () {};
      var mq = window.matchMedia(query);
      if (!mq) return function () {};
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", listener);
        return function () {
          try {
            mq.removeEventListener("change", listener);
          } catch (_e) {}
        };
      }
      if (typeof mq.addListener === "function") {
        mq.addListener(listener);
        return function () {
          try {
            mq.removeListener(listener);
          } catch (_e) {}
        };
      }
    } catch (_err) {}
    return function () {};
  }

  /* =========================================================
     5) معالج الأخطاء العام (Global ErrorBoundary) بدلاً من الشاشة البيضاء
     ========================================================= */
  var errorBoundaryShown = false;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isBenignError(message) {
    var m = String(message || "").trim();
    if (!m) return true;
    if (/ResizeObserver loop/i.test(m)) return true;
    if (m === "Script error." || m === "Script error") return true;
    if (/Non-Error promise rejection/i.test(m)) return true;
    if (/Loading chunk|Failed to fetch dynamically imported module/i.test(m)) return false;
    return false;
  }

  function showErrorBoundary(rawErr, sourceLabel) {
    var msg = "";
    var stack = "";
    if (rawErr && typeof rawErr === "object") {
      msg = rawErr.message || String(rawErr);
      stack = rawErr.stack || "";
    } else {
      msg = String(rawErr || "خطأ غير معروف");
    }

    if (isBenignError(msg)) return;

    try {
      console.error("[Al-Maidan ErrorBoundary]", sourceLabel || "", rawErr);
    } catch (_e) {}

    if (errorBoundaryShown) return;
    errorBoundaryShown = true;

    var renderFallback = function () {
      try {
        var existing = document.getElementById("al-maidan-error-boundary");
        if (existing) existing.remove();

        var overlay = document.createElement("div");
        overlay.id = "al-maidan-error-boundary";
        overlay.setAttribute("role", "alertdialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.dir = "rtl";
        overlay.style.cssText =
          "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(5,8,20,0.94);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:#f8fafc;font-family:'Cairo',system-ui,-apple-system,sans-serif;overflow-y:auto;-webkit-overflow-scrolling:touch;";

        var techDetails = [
          sourceLabel ? "المصدر: " + sourceLabel : "",
          "الخطأ: " + msg,
          stack ? "\n" + String(stack).slice(0, 700) : ""
        ]
          .filter(Boolean)
          .join("\n");

        overlay.innerHTML =
          '<div style="width:min(540px,100%);background:rgba(15,23,42,0.92);border:1.5px solid rgba(6,182,212,0.45);border-radius:20px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,0.6);text-align:center;">' +
          '<div style="font-size:2.6rem;margin-bottom:8px;">🛠️</div>' +
          '<h2 style="margin:0 0 8px;font-size:1.3rem;font-weight:900;color:#38bdf8;">عذراً، حدث خلل تقني غير متوقع</h2>' +
          '<p style="margin:0 0 16px;font-size:0.92rem;color:#cbd5e1;line-height:1.6;">تم منع تعليق الشاشة لحماية جلستك. يمكنك إعادة تحميل الصفحة أو إغلاق هذا التنبيه لمتابعة اللعب.</p>' +
          '<details style="text-align:right;margin-bottom:18px;background:rgba(2,6,23,0.7);border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:10px 12px;">' +
          '<summary style="cursor:pointer;font-size:0.84rem;font-weight:700;color:#94a3b8;">عرض التفاصيل التقنية للخطأ</summary>' +
          '<pre dir="ltr" style="margin:8px 0 0;white-space:pre-wrap;word-break:break-word;font-size:0.74rem;color:#fca5a5;max-height:180px;overflow-y:auto;">' +
          escapeHtml(techDetails) +
          "</pre>" +
          "</details>" +
          '<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;">' +
          '<button type="button" id="am-eb-reload" style="padding:10px 20px;border-radius:12px;border:none;background:linear-gradient(135deg,#06b6d4,#0284c7);color:#020617;font-weight:800;font-size:0.92rem;cursor:pointer;">🔄 إعادة تحميل الصفحة</button>' +
          '<button type="button" id="am-eb-dismiss" style="padding:10px 18px;border-radius:12px;border:1px solid rgba(148,163,184,0.4);background:rgba(30,41,59,0.85);color:#f8fafc;font-weight:700;font-size:0.88rem;cursor:pointer;">إغلاق ومتابعة</button>' +
          "</div>" +
          "</div>";

        (document.body || document.documentElement).appendChild(overlay);
        var relBtn = document.getElementById("am-eb-reload");
        var disBtn = document.getElementById("am-eb-dismiss");
        if (relBtn) {
          relBtn.addEventListener("click", function () {
            try {
              window.location.reload();
            } catch (_e) {}
          });
        }
        if (disBtn) {
          disBtn.addEventListener("click", function () {
            errorBoundaryShown = false;
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          });
        }
      } catch (_renderErr) {}
    };

    if (document.body) {
      renderFallback();
    } else {
      window.addEventListener("DOMContentLoaded", renderFallback, { once: true });
    }
  }

  window.addEventListener("error", function (event) {
    if (!event) return;
    // تجاهل أخطاء تحميل الصور/الملفات الثانوية التي لها معالج onerror خاص بها
    if (event.target && event.target !== window) return;
    var errObj = event.error || new Error(event.message || "Runtime Error");
    var src = event.filename ? event.filename + ":" + (event.lineno || 0) : "window.onerror";
    showErrorBoundary(errObj, src);
  });

  window.addEventListener("unhandledrejection", function (event) {
    if (!event) return;
    var reason = event.reason;
    var msg = reason && typeof reason === "object" ? reason.message || String(reason) : String(reason || "");
    // تجاهل أخطاء الشبكة أو Firebase العابرة التي تُعالج داخل التطبيق
    if (/Failed to fetch|NetworkError|Load failed|auth\/|permission_denied|AbortError|NotAllowedError/i.test(msg)) {
      return;
    }
    showErrorBoundary(reason || "Unhandled Promise Rejection", "unhandledrejection");
  });

  window.generateId = generateId;
  window.AlMaidanSafari = {
    generateId: generateId,
    safeStorageGet: safeStorageGet,
    safeStorageSet: safeStorageSet,
    safeStorageRemove: safeStorageRemove,
    hasUserGesture: function () {
      return userGestureReceived;
    },
    getAudioContext: createOrResumeAudioContext,
    unlockAudio: unlockAudioOnGesture,
    isPortraitViewport: isPortraitViewport,
    subscribeMediaQuery: subscribeMediaQuery,
    showErrorBoundary: showErrorBoundary
  };
  window.AlMaidanErrorBoundary = {
    show: showErrorBoundary,
    reset: function () {
      errorBoundaryShown = false;
      var el = document.getElementById("al-maidan-error-boundary");
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
  };
})();
