/**
 * مكوّن اكتشاف وحظر مانع الإعلانات (AdBlockDetector) لمنصة «الميدان»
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
      return this._detected;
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
      if (!document || !document.body) return;
      if (this._overlayEl && document.body.contains(this._overlayEl)) return;

      const el = document.createElement("div");
      el.id = "adblock-blocking-overlay";
      el.className = "adblock-blocking-overlay";
      el.setAttribute("role", "alertdialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "adblock-block-title");
      el.innerHTML = `
        <div class="adblock-blocking-card">
          <div class="adblock-blocking-icon" aria-hidden="true">🛡️</div>
          <h2 id="adblock-block-title" class="adblock-blocking-title">يرجى تعطيل مانع الإعلانات للمتابعة</h2>
          <p class="adblock-blocking-desc">
            يبدو أنك تستخدم أداة لمنع الإعلانات في متصفحك. منصة <strong>«الميدان»</strong> مجانية للجميع وتعتمد على الإعلانات للاستمرار في تقديم ألعاب الجمعات والتحديثات المستمرة.
          </p>
          <p class="adblock-blocking-hint">
            قم بتعطيل مانع الإعلانات لهذا الموقع ثم اضغط على الزر أدناه لمتابعة اللعب فوراً.
          </p>
          <button type="button" id="btn-adblock-reload" class="btn btn-primary btn-lg adblock-reload-btn">
            🔄 لقد عطّلت مانع الإعلانات — تحديث الصفحة
          </button>
        </div>
      `;

      document.body.appendChild(el);
      document.body.style.overflow = "hidden";
      this._overlayEl = el;

      const reloadBtn = el.querySelector("#btn-adblock-reload");
      if (reloadBtn) {
        reloadBtn.addEventListener("click", () => {
          window.location.reload();
        });
      }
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
