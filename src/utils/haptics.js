/**
 * محرك الاهتزاز اللمسي الذكي لمنصة «تعليلة» (Taaleelah Smart Haptics Engine)
 * - يعمل فوق navigator.vibrate مع حماية صامتة تماماً على iOS والمتصفحات غير الداعمة
 * - يحترم تفضيل تقليل الحركة (prefers-reduced-motion: reduce) تلقائياً
 * - يحفظ تفضيل المستخدم في localStorage تحت المفتاح taaleelah_haptics_enabled (الافتراضي true)
 */
(function () {
  "use strict";

  const STORAGE_KEY = "taaleelah_haptics_enabled";

  const PATTERNS = Object.freeze({
    tap: Object.freeze([12]),
    buzzer: Object.freeze([25]),
    correct: Object.freeze([20, 40, 35]),
    wrong: Object.freeze([55, 35, 55]),
    special: Object.freeze([30, 35, 30, 35, 60]),
    tick: Object.freeze([10])
  });

  const listeners = new Set();

  function loadEnabled() {
    try {
      if (typeof window === "undefined" || !window.localStorage) return true;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null || raw === undefined || raw === "") return true;
      const clean = String(raw).trim().toLowerCase();
      return clean !== "false" && clean !== "0" && clean !== "off";
    } catch (_err) {
      return true;
    }
  }

  let enabledCache = loadEnabled();

  function saveEnabled(enabled) {
    enabledCache = Boolean(enabled);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, enabledCache ? "true" : "false");
      }
    } catch (_err) {}
  }

  function isSupported() {
    try {
      return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
    } catch (_err) {
      return false;
    }
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch (_err) {
      return false;
    }
  }

  function notifyListeners(nextVal) {
    listeners.forEach((fn) => {
      try {
        fn(nextVal);
      } catch (_err) {}
    });
    try {
      if (typeof window !== "undefined" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("taaleelah:haptics-change", { detail: { enabled: nextVal } }));
      }
    } catch (_err) {}
  }

  function vibrate(pattern) {
    if (!enabledCache) return false;
    if (prefersReducedMotion()) return false;
    if (!isSupported()) return false;
    try {
      const payload = Array.isArray(pattern) ? pattern.slice() : pattern;
      return Boolean(navigator.vibrate(payload));
    } catch (_err) {
      return false;
    }
  }

  const TaaleelahHaptics = {
    STORAGE_KEY,
    PATTERNS,

    isSupported,
    prefersReducedMotion,

    isEnabled() {
      enabledCache = loadEnabled();
      return enabledCache;
    },

    setEnabled(value, opts = null) {
      const next = Boolean(value);
      saveEnabled(next);
      notifyListeners(next);
      const silent = Boolean(opts && opts.silent);
      if (next && !silent) {
        vibrate(PATTERNS.tap);
      }
      return next;
    },

    toggle(opts = null) {
      return this.setEnabled(!this.isEnabled(), opts);
    },

    onChange(callback) {
      if (typeof callback !== "function") return () => {};
      listeners.add(callback);
      return () => listeners.delete(callback);
    },

    vibrate,

    stop() {
      if (!isSupported()) return false;
      try {
        return Boolean(navigator.vibrate(0));
      } catch (_err) {
        return false;
      }
    },

    /** فتح بطاقة سؤال على اللوحة */
    tap() {
      return vibrate(PATTERNS.tap);
    },

    /** ضغطة الجرس في واجهات اللاعبين وتحدي الجمهور */
    buzzer() {
      return vibrate(PATTERNS.buzzer);
    },

    /** احتساب إجابة صحيحة */
    correct() {
      return vibrate(PATTERNS.correct);
    },

    /** إجابة خاطئة أو انتهاء الوقت أو خطأ X في تحدي الجمهور */
    wrong() {
      return vibrate(PATTERNS.wrong);
    },

    /** كشف Daily Double أو تفعيل مضاعفة 2x أو إعلان الفائز */
    special() {
      return vibrate(PATTERNS.special);
    },

    /** آخر 3 ثوانٍ من المؤقّت (3، 2، 1) */
    tick() {
      return vibrate(PATTERNS.tick);
    }
  };

  window.TaaleelahHaptics = TaaleelahHaptics;
})();
