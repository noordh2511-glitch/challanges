/**
 * شاشة الانترو الافتتاحية لمنصة «تعليلة» (Intro / Splash Screen)
 * - تُعرض كطبقة Overlay فوق المحتوى المحمّل (لا تحجب محتوى الصفحة عن محركات البحث أو AdSense)
 * - تظهر مرة واحدة فقط في الجلسة عبر sessionStorage
 * - تختفي تلقائياً خلال ~2.2 ثانية أو فوراً عند النقر في أي مكان أو على زر «تخطي»
 * - تُزال نهائياً من الـ DOM وتُعطّل pointer-events فور بدء الاختفاء لضمان عدم إعاقة أي نقرة
 */
(function () {
  "use strict";

  const SESSION_KEY = "almaidan_intro_seen_v1";
  const AUTO_DISMISS_MS = 650;
  const FADE_OUT_MS = 260;
  const BOT_UA_RE = /(googlebot|adsbot|mediapartners-google|bingbot|yandex|duckduckbot|baiduspider|slurp|facebookexternalhit|twitterbot|lighthouse|pagespeed)/i;

  function isCompanionModeUrl() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      return params.has("mode");
    } catch (_err) {
      return false;
    }
  }

  function isBotOrAutomated() {
    try {
      if (navigator.webdriver) return true;
      const ua = String(navigator.userAgent || "");
      return BOT_UA_RE.test(ua);
    } catch (_err) {
      return false;
    }
  }

  function hasSeenIntroInSession() {
    try {
      if (window.localStorage && window.localStorage.getItem(SESSION_KEY) === "1") return true;
      return Boolean(window.sessionStorage && window.sessionStorage.getItem(SESSION_KEY) === "1");
    } catch (_err) {
      return false;
    }
  }

  function markIntroSeen() {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(SESSION_KEY, "1");
      }
      if (window.sessionStorage) {
        window.sessionStorage.setItem(SESSION_KEY, "1");
      }
    } catch (_err) {}
  }

  function isIntroDisabledByAdmin() {
    try {
      if (
        window.AlMaidanPlatform &&
        typeof window.AlMaidanPlatform.getSiteSettings === "function" &&
        window.AlMaidanPlatform.getSiteSettings().introEnabled === false
      ) {
        return true;
      }
      const raw = window.localStorage && window.localStorage.getItem("al_maidan_config_cache_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.siteSettings && parsed.siteSettings.introEnabled === false) {
          return true;
        }
      }
    } catch (_err) {}
    return false;
  }

  function initIntroSplash() {
    const splashEl = document.getElementById("almaidan-intro-splash");
    if (!splashEl) return;

    // تخطٍ فوري إذا تم تعطيل الانترو من لوحة الإدارة أو عُرض في هذه الجلسة أو في شاشات الهواتف/التلفزيون أو لبوتات الفهرسة
    if (isIntroDisabledByAdmin() || hasSeenIntroInSession() || isCompanionModeUrl() || isBotOrAutomated()) {
      splashEl.style.pointerEvents = "none";
      splashEl.remove();
      return;
    }

    // تسجيل العرض فوراً حتى لا يظهر مجدداً عند عمل Refresh
    markIntroSeen();

    let dismissed = false;
    let autoTimer = null;

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      if (autoTimer) {
        clearTimeout(autoTimer);
        autoTimer = null;
      }
      splashEl.style.pointerEvents = "none";
      splashEl.classList.add("is-fading-out");
      splashEl.setAttribute("aria-hidden", "true");
      document.removeEventListener("keydown", onKeyDown);

      window.setTimeout(() => {
        if (splashEl && splashEl.parentNode) {
          splashEl.parentNode.removeChild(splashEl);
        }
      }, FADE_OUT_MS);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        dismiss();
      }
    };

    // إظهار الطبقة بسلاسة فوق المحتوى المحمّل
    splashEl.hidden = false;
    splashEl.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      splashEl.classList.add("is-active");
    });

    // تخطي فوري عند النقر في أي مكان على الشاشة أو زر التخطي
    splashEl.addEventListener("click", () => dismiss());
    const skipBtn = splashEl.querySelector("#btn-skip-intro-splash");
    if (skipBtn) {
      skipBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        dismiss();
      });
    }
    document.addEventListener("keydown", onKeyDown);

    // احترام تفضيل تقليل الحركة (prefers-reduced-motion) بمدة أقصر
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    autoTimer = window.setTimeout(dismiss, prefersReduced ? 400 : AUTO_DISMISS_MS);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initIntroSplash, { once: true });
  } else {
    initIntroSplash();
  }
})();
