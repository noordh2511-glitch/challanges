/**
 * وحدة التحليلات وإدارة المساحات الإعلانية الآمنة لمنصة «تعليلة»
 * - Google Analytics 4 (GA4): دالة trackEvent(eventName, params) آمنة تتحقق من وجود window.gtag قبل الإرسال
 * - Google AdSense: تهيئة آمنة ومنضبطة لمواضع الإعلانات المتجاوبة (.almaidan-ad-slot) بما يتوافق مع سياسات Google
 */
(function () {
  "use strict";

  const NUMERIC_SLOT_RE = /^\d{6,}$/;
  const APP_VERSION = "v6.0.48";
  window.TAALEELAH_APP_VERSION = APP_VERSION;

  function setUserProperties(props) {
    try {
      if (typeof window.gtag !== "function" || !props || typeof props !== "object") return false;
      const clean = {};
      Object.keys(props).forEach((k) => {
        const v = props[k];
        if (v !== undefined && v !== null && v !== "") clean[k] = String(v);
      });
      if (Object.keys(clean).length === 0) return false;
      window.gtag("set", "user_properties", clean);
      return true;
    } catch (_err) {
      return false;
    }
  }

  /**
   * إرسال حدث تحليلي آمن إلى Google Analytics 4 (GA4)
   * @param {string} eventName اسم الحدث (مثل game_start, category_select, round_complete)
   * @param {Record<string, any>} [params] معاملات إضافية للحدث
   */
  function trackEvent(eventName, params) {
    try {
      const cleanName = typeof eventName === "string" ? eventName.trim() : "";
      if (!cleanName) return false;
      if (typeof window.gtag !== "function") return false;

      const payload = {};
      if (params && typeof params === "object") {
        Object.keys(params).forEach((key) => {
          const val = params[key];
          if (val !== undefined && val !== null && val !== "") {
            payload[key] = val;
          }
        });
      }

      window.gtag("event", cleanName, payload);
      return true;
    } catch (_err) {
      return false;
    }
  }

  /**
   * التحقق مما إذا كان المستخدم يملك رصيد ألعاب خالية من الإعلانات أو أن الصفحة في وضع شاشة فرعية (?mode=...)
   */
  function shouldSuppressAds() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.has("mode")) return true;
    } catch (_err) {}

    try {
      if (window.AlMaidanPlatform) {
        if (
          typeof window.AlMaidanPlatform.getSiteSettings === "function" &&
          window.AlMaidanPlatform.getSiteSettings().adsEnabled === false
        ) {
          return true;
        }
        if (
          typeof window.AlMaidanPlatform.getUnlockedGames === "function" &&
          window.AlMaidanPlatform.getUnlockedGames() > 0
        ) {
          return true;
        }
      }
    } catch (_err) {}

    return false;
  }

  /**
   * تهيئة حاويات AdSense المتجاوبة في المواضع الآمنة الظاهرة فقط
   * - تتجنب إرسال طلب لـ AdSense إذا كان data-ad-slot ما زال placeholder (XXXXXXXXXX) لمنع أخطاء 400
   * - تتخطى الحاويات المخفية (offsetWidth === 0) حتى تظهر فعلياً
   */
  function initAdSlots(rootEl) {
    const scope = rootEl && typeof rootEl.querySelectorAll === "function" ? rootEl : document;
    const wrappers = scope.querySelectorAll(".ad-slot-section[data-ad-placement]");
    if (!wrappers || wrappers.length === 0) return;

    const suppress = shouldSuppressAds();

    wrappers.forEach((wrapper) => {
      if (suppress) {
        wrapper.hidden = true;
        return;
      }

      const ins = wrapper.querySelector("ins.adsbygoogle");
      if (!ins) return;

      const slotId = String(ins.getAttribute("data-ad-slot") || "").trim();
      const clientId = String(ins.getAttribute("data-ad-client") || "").trim();

      // إذا لم يتم ضبط رقم وحدة إعلانية (data-ad-slot) فعلي بعد، تُبقى الحاوية مخفية بأمان دون أخطاء
      if (!NUMERIC_SLOT_RE.test(slotId) || !/^ca-pub-\d{10,}$/.test(clientId)) {
        wrapper.setAttribute("data-ad-state", "unconfigured");
        return;
      }

      wrapper.removeAttribute("data-ad-state");
      wrapper.hidden = false;

      if (ins.dataset.adInitialized === "1") return;
      if (wrapper.offsetWidth === 0 || wrapper.offsetParent === null) return;

      try {
        ins.dataset.adInitialized = "1";
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (_err) {
        ins.dataset.adInitialized = "0";
      }
    });
  }

  function refreshAdSlots(rootEl) {
    window.requestAnimationFrame(() => initAdSlots(rootEl));
  }

  // تهيئة تلقائية بعد اكتمال تحميل الصفحة
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => refreshAdSlots(), { once: true });
  } else {
    refreshAdSlots();
  }

  window.trackEvent = trackEvent;
  window.AlMaidanAnalytics = {
    APP_VERSION,
    trackEvent,
    setUserProperties,
    initAdSlots,
    refreshAdSlots
  };
})();
