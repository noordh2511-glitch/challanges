/**
 * مكوّن الإعلان الفاصل قبل بدء أي لعبة (AdInterstitialModal) + منقّي رسائل الخطأ الودّية
 * - يدعم Google AdSense H5 Games Ads (window.adBreak) تلقائياً عند توفره
 * - يعرض نافذة إعلان كاملة بملء الشاشة مع حاوية إعلان جاهزة (.ad-slot) وعدّاد تنازلي 5 ثوانٍ كبديل فوري
 * - يحوّل أي رسالة خطأ تقنية أو إنجليزية (مثل PERMISSION_DENIED) إلى رسالة عربية واضحة وسلسة
 */
(function () {
  "use strict";

  const COUNTDOWN_SECONDS = 5;
  const ADBREAK_TIMEOUT_MS = 1600;
  const TECH_ERROR_RE =
    /(permission_denied|permission denied|firebase|google\s*sheets|auth\/|database\/|rtdb|firestore|failed to fetch|networkerror|typeerror|syntaxerror|referenceerror|\bpwa\b|\bapi\b|\bjson\b|\btsv\b|\bcsv\b|localstorage|cache|cors|quota|err_|unexpected token)/i;
  const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * يحوّل أي خطأ تقني أو إنجليزي إلى رسالة عربية ودّية ومفهومة للاعب العادي
   */
  function formatFriendlyError(err, fallback = "تعذّر إتمام العملية حالياً، يرجى المحاولة مرة أخرى.") {
    const raw =
      typeof err === "string"
        ? err.trim()
        : err && typeof err.message === "string"
          ? err.message.trim()
          : "";
    if (!raw) return fallback;
    if (TECH_ERROR_RE.test(raw) || !ARABIC_CHAR_RE.test(raw)) {
      return fallback;
    }
    return raw;
  }

  class AdInterstitialController {
    constructor() {
      this._isOpen = false;
      this._timerId = null;
      this._hasShownOnce = false;
      this._overlayEl = null;
    }

    _ensureOverlay() {
      if (this._overlayEl && document.body.contains(this._overlayEl)) {
        return this._overlayEl;
      }
      const existing = document.getElementById("ad-interstitial-modal");
      if (existing) {
        this._overlayEl = existing;
        return existing;
      }
      const el = document.createElement("div");
      el.id = "ad-interstitial-modal";
      el.className = "ad-interstitial-overlay";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "ad-interstitial-title");
      el.setAttribute("aria-hidden", "true");
      el.hidden = true;
      document.body.appendChild(el);
      this._overlayEl = el;
      return el;
    }

    _clearTimer() {
      if (this._timerId) {
        clearInterval(this._timerId);
        this._timerId = null;
      }
    }

    _tryNativeAdBreak(gameName) {
      return new Promise((resolve) => {
        if (typeof window.adBreak !== "function") {
          resolve({ handled: false });
          return;
        }

        let settled = false;
        const finish = (handled) => {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          resolve({ handled: Boolean(handled) });
        };

        const safetyTimer = setTimeout(() => finish(false), ADBREAK_TIMEOUT_MS);

        try {
          window.adBreak({
            type: this._hasShownOnce ? "next" : "start",
            name: String(gameName || "start-game").slice(0, 48),
            beforeAd: () => {
              if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
                this._prevMuted = Boolean(window.SeenJeemAudio.muted);
                if (!this._prevMuted) window.SeenJeemAudio.setMuted(true);
              }
            },
            afterAd: () => {
              if (
                window.SeenJeemAudio &&
                typeof window.SeenJeemAudio.setMuted === "function" &&
                this._prevMuted === false
              ) {
                window.SeenJeemAudio.setMuted(false);
              }
            },
            adBreakDone: (placementInfo) => {
              const status = placementInfo && placementInfo.breakStatus;
              finish(status === "viewed");
            }
          });
        } catch (_err) {
          finish(false);
        }
      });
    }

    _showFallbackModal(gameName) {
      return new Promise((resolve) => {
        const overlay = this._ensureOverlay();
        this._clearTimer();

        let secondsLeft = COUNTDOWN_SECONDS;
        const safeLabel = escapeHtml(String(gameName || "الميدان"));

        overlay.innerHTML = `
          <div class="ad-interstitial-card">
            <div class="ad-interstitial-top">
              <span class="ad-interstitial-badge">إعلان • الميدان</span>
              <span id="ad-countdown-pill" class="ad-countdown-pill">سيبدأ اللعب خلال <strong>${secondsLeft}</strong> ثوانٍ</span>
            </div>

            <div class="ad-interstitial-header">
              <h2 id="ad-interstitial-title" class="ad-interstitial-title">استعد للانطلاق في «${safeLabel}» 🎯</h2>
              <p class="ad-interstitial-sub">استراحة قصيرة لدعم استمرار المنصة مجاناً للجميع</p>
            </div>

            <div class="ad-slot" id="ad-interstitial-slot" data-ad-slot="interstitial" aria-label="مساحة إعلانية">
              <div class="ad-slot-placeholder">
                <span class="ad-slot-icon" aria-hidden="true">🏟️</span>
                <strong class="ad-slot-brand">منصة الميدان للألعاب الجماعية</strong>
                <span class="ad-slot-note">مساحة إعلانية مخصّصة — تحدّى أصدقاءك في التحدي الثقافي، برا السالفة، مافيا، وتحدي الجمهور</span>
              </div>
            </div>

            <div class="ad-progress-track" aria-hidden="true">
              <div id="ad-progress-fill" class="ad-progress-fill" style="width: 0%"></div>
            </div>

            <div class="ad-interstitial-actions">
              <button type="button" id="btn-ad-continue" class="btn btn-primary btn-lg ad-continue-btn" disabled>
                ⏳ انتظر ${secondsLeft} ثوانٍ...
              </button>
            </div>
          </div>
        `;

        overlay.hidden = false;
        overlay.classList.add("open");
        overlay.setAttribute("aria-hidden", "false");

        const continueBtn = overlay.querySelector("#btn-ad-continue");
        const pillEl = overlay.querySelector("#ad-countdown-pill");
        const fillEl = overlay.querySelector("#ad-progress-fill");

        // تفعيل حركة شريط التقدّم بسلاسة
        requestAnimationFrame(() => {
          if (fillEl) fillEl.style.width = `${Math.round(((COUNTDOWN_SECONDS - secondsLeft + 0.2) / COUNTDOWN_SECONDS) * 100)}%`;
        });

        const updateUi = () => {
          const pct = Math.min(100, Math.round(((COUNTDOWN_SECONDS - secondsLeft) / COUNTDOWN_SECONDS) * 100));
          if (fillEl) fillEl.style.width = `${pct}%`;

          if (secondsLeft > 0) {
            if (pillEl) pillEl.innerHTML = `سيبدأ اللعب خلال <strong>${secondsLeft}</strong> ثوانٍ`;
            if (continueBtn) {
              continueBtn.disabled = true;
              continueBtn.textContent = `⏳ انتظر ${secondsLeft} ثوانٍ...`;
            }
          } else {
            if (pillEl) pillEl.innerHTML = `✅ <strong>جاهز للانطلاق!</strong>`;
            if (continueBtn) {
              continueBtn.disabled = false;
              continueBtn.classList.add("is-ready");
              continueBtn.textContent = "▶️ متابعة اللعب";
              try {
                continueBtn.focus();
              } catch (_err) {}
            }
          }
        };

        this._timerId = setInterval(() => {
          secondsLeft = Math.max(0, secondsLeft - 1);
          updateUi();
          if (secondsLeft <= 0) {
            this._clearTimer();
          }
        }, 1000);

        const done = () => {
          this._clearTimer();
          overlay.classList.remove("open");
          overlay.setAttribute("aria-hidden", "true");
          overlay.hidden = true;
          this._isOpen = false;
          this._hasShownOnce = true;
          resolve();
        };

        if (continueBtn) {
          continueBtn.addEventListener("click", () => {
            if (secondsLeft > 0) return;
            done();
          });
        }
      });
    }

    /**
     * يعرض الإعلان الفاصل قبل بدء أي لعبة أو طور جديد، ثم ينفّذ onContinue
     */
    async showBeforeGame({ gameName = "الميدان", onContinue = null } = {}) {
      if (this._isOpen) {
        if (typeof onContinue === "function") onContinue();
        return;
      }
      this._isOpen = true;

      try {
        const nativeRes = await this._tryNativeAdBreak(gameName);
        if (nativeRes && nativeRes.handled) {
          this._hasShownOnce = true;
          this._isOpen = false;
        } else {
          await this._showFallbackModal(gameName);
        }
      } catch (_err) {
        this._clearTimer();
        this._isOpen = false;
      }

      if (typeof onContinue === "function") {
        onContinue();
      }
    }
  }

  window.AlMaidanFriendlyError = formatFriendlyError;
  window.AdInterstitialModal = new AdInterstitialController();
})();
