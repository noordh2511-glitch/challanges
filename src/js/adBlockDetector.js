/**
 * مكوّن اكتشاف وحظر مانع الإعلانات (AdBlockDetector) لمنصة «تعليلة»
 * - يفحص عبر طريقتين:
 *   1) محاولة fetch لـ adsbygoogle.js مع mode: 'no-cors' (فقط عند navigator.onLine === true)
 *   2) فحص عنصر طُعم (Bait element) بكلاسات adsbox ad-banner
 * - عند الاكتشاف يعرض شاشة حظر كاملة (z-index: 999999) لا يمكن إغلاقها مع زر تحديث الصفحة
 */
(function () {
  "use strict";

  const ADSENSE_SCRIPT_URL =
    "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8453095755766051";

  class AdBlockDetectorController {
    constructor() {
      this._detected = false;
      this._overlayEl = null;
      this._checkedOnce = false;
    }

    isBlocked() {
      // غير حاجب للّعب نهائياً — يُعيد false حتى لا يمنع تشغيل أي طور
      return false;
    }

    /**
     * فحص عنصر الطُعم (adsbox ad-banner)
     */
    checkBaitElement() {
      return new Promise((resolve) => {
        try {
          if (!document || !document.body) {
            resolve(false);
            return;
          }
          const bait = document.createElement("div");
          bait.className = "adsbox ad-banner pub_300x250 pub_300x250m text-ad";
          bait.setAttribute("aria-hidden", "true");
          bait.style.cssText =
            "width:1px;height:1px;position:absolute;left:-9999px;top:-9999px;pointer-events:none;opacity:0.01;";
          bait.innerHTML = "&nbsp;";
          document.body.appendChild(bait);

          setTimeout(() => {
            let blocked = false;
            try {
              const style = window.getComputedStyle ? window.getComputedStyle(bait) : null;
              if (
                !document.body.contains(bait) ||
                bait.offsetParent === null ||
                bait.offsetHeight === 0 ||
                bait.offsetWidth === 0 ||
                bait.clientHeight === 0 ||
                (style && (style.display === "none" || style.visibility === "hidden" || style.opacity === "0"))
              ) {
                blocked = true;
              }
            } catch (_err) {
              blocked = false;
            } finally {
              try {
                bait.remove();
              } catch (_e) {}
            }
            resolve(blocked);
          }, 120);
        } catch (_err) {
          resolve(false);
        }
      });
    }

    /**
     * فحص الشبكة عبر fetch(..., { mode: 'no-cors' }) فقط عند توفر الإنترنت
     */
    async checkNetworkFetch() {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return false;
      }
      if (typeof fetch !== "function") return false;
      try {
        await fetch(ADSENSE_SCRIPT_URL, {
          method: "HEAD",
          mode: "no-cors",
          cache: "no-store"
        });
        return false;
      } catch (_err) {
        // فقط إذا كان الاتصال لا يزال متوفراً نعتبره حظراً من مانع الإعلانات
        return typeof navigator === "undefined" || navigator.onLine !== false;
      }
    }

    async detect() {
      // لا نحظر المستخدمين أثناء اللعب بدون إنترنت (وضع الأوفلاين)
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return false;
      }
      // استثناء صفحات الهاتف الثانوية أو التحقق الكامل في المنصة
      const [baitBlocked, fetchBlocked] = await Promise.all([
        this.checkBaitElement(),
        this.checkNetworkFetch()
      ]);

      this._detected = Boolean(baitBlocked || fetchBlocked);
      if (this._detected) {
        this.showBlockingScreen();
      }
      return this._detected;
    }

    showBlockingScreen() {
      // إشعار لطيف غير حاجب وقابل للإغلاق الفوري (لا يوقف اللعب أبداً)
      if (!document || !document.body) return;
      if (this._overlayEl && document.body.contains(this._overlayEl)) return;
      try {
        if (window.sessionStorage && window.sessionStorage.getItem("almaidan_adblock_notice_dismissed") === "1") {
          return;
        }
      } catch (_e) {}

      const el = document.createElement("aside");
      el.id = "adblock-gentle-notice";
      el.className = "adblock-gentle-notice";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.innerHTML = `
        <div class="adblock-gentle-content">
          <span class="adblock-gentle-icon" aria-hidden="true">💛</span>
          <p class="adblock-gentle-text">
            منصة <strong>«تعليلة»</strong> مجانية للجميع — استثناؤها من مانع الإعلانات يدعم استمرار الألعاب المجانية والتحديثات.
          </p>
          <button type="button" id="btn-adblock-dismiss" class="adblock-gentle-close" aria-label="إغلاق الإشعار" title="إغلاق">✕</button>
        </div>
      `;

      document.body.appendChild(el);
      this._overlayEl = el;

      const dismiss = () => {
        try {
          if (window.sessionStorage) window.sessionStorage.setItem("almaidan_adblock_notice_dismissed", "1");
        } catch (_e) {}
        if (el && el.parentNode) el.parentNode.removeChild(el);
      };

      const closeBtn = el.querySelector("#btn-adblock-dismiss");
      if (closeBtn) {
        closeBtn.addEventListener("click", dismiss);
      }
      setTimeout(dismiss, 9000);
    }

    init() {
      if (this._checkedOnce) return;
      this._checkedOnce = true;

      // إذا كان لدى اللاعب رصيد ألعاب مدفوعة بدون إعلانات أو كان أوفلاين لا نُعيق تجربته
      const runCheck = () => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        this.detect().catch(() => {});
      };

      if (document.readyState === "complete") {
        setTimeout(runCheck, 900);
      } else {
        window.addEventListener("load", () => setTimeout(runCheck, 900), { once: true });
      }
    }
  }

  window.AdBlockDetector = new AdBlockDetectorController();
})();
