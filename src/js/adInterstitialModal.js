/**
 * مكوّن الإعلان الفاصل قبل بدء أي لعبة (AdInterstitialModal) + منقّي رسائل الخطأ الودّية
 * - يتحقق أولاً من رصيد اللاعب المدفوع (unlockedGames > 0): إذا توفر رصيد يخصم لعبة واحدة ويبدأ اللعب مباشرة بدون إعلان
 * - عند عدم توفر رصيد يعرض شاشة كاملة بخيارين:
 *   1) «متابعة اللعب مجاناً (مع إعلان)» — يستدعي window.adBreak عند توفره أو يعرض حاوية إعلان (.ad-slot) مع عدّاد تنازلي 5 ثوانٍ
 *   2) «العب بدون إعلان (0.50 د.أ)» — يفتح نافذة الدفع عبر كليك (PaymentModal)
 * - يحوّل أي رسالة خطأ تقنية أو إنجليزية (مثل PERMISSION_DENIED) إلى رسالة عربية واضحة وسلسة
 */
(function () {
  "use strict";

  const COUNTDOWN_SECONDS = 5;
  const ADBREAK_TIMEOUT_MS = 1600;
  const FIRST_GAME_SESSION_KEY = "taaleelah_first_game_played";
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
      this._firstGamePlayed = false;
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

    _closeOverlay() {
      this._clearTimer();
      if (this._overlayEl) {
        this._overlayEl.classList.remove("open");
        this._overlayEl.setAttribute("aria-hidden", "true");
        this._overlayEl.hidden = true;
      }
      this._isOpen = false;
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

    _getSingleGamePriceLabel() {
      const cfg = window.AlMaidanPlatform ? window.AlMaidanPlatform.getMonetization() : null;
      const price = cfg && Number(cfg.singleGamePrice) > 0 ? Number(cfg.singleGamePrice) : 0.5;
      return `${price.toFixed(2)} د.أ`;
    }

    /**
     * شاشة الاختيار بين اللعب مجاناً (مع إعلان) أو اللعب بدون إعلان (كليك)
     */
    _showChoiceAndAdModal(gameName) {
      return new Promise((resolve) => {
        const overlay = this._ensureOverlay();
        this._clearTimer();
        const safeLabel = escapeHtml(String(gameName || "تعليلة"));
        const priceLabel = this._getSingleGamePriceLabel();

        const renderChoiceView = () => {
          overlay.innerHTML = `
            <div class="ad-interstitial-card">
              <div class="ad-interstitial-top">
                <span class="ad-interstitial-badge">🌙 تعليلة</span>
                <span class="ad-countdown-pill">اختر طريقة البدء</span>
              </div>

              <div class="ad-interstitial-header">
                <h2 id="ad-interstitial-title" class="ad-interstitial-title">استعد للانطلاق في «${safeLabel}» 🎯</h2>
                <p class="ad-interstitial-sub">يمكنك اللعب مجاناً بدعم الإعلانات، أو فتح ألعاب بدون إعلانات عبر كليك</p>
              </div>

              <div class="ad-choice-stack">
                <button type="button" id="btn-ad-play-free" class="btn btn-primary btn-lg ad-choice-btn">
                  ▶️ متابعة اللعب مجاناً (مع إعلان)
                </button>
                <button type="button" id="btn-ad-play-adfree" class="btn btn-amber btn-lg ad-choice-btn">
                  💎 العب بدون إعلان (${escapeHtml(priceLabel)})
                </button>
              </div>

              <div class="ad-choice-footnote">
                تفعيل الرصيد يمنحك دخولاً فورياً بدون إعلانات في جميع ألعاب المنصة.
              </div>
            </div>
          `;

          const freeBtn = overlay.querySelector("#btn-ad-play-free");
          const paidBtn = overlay.querySelector("#btn-ad-play-adfree");

          if (freeBtn) {
            freeBtn.addEventListener("click", async () => {
              freeBtn.disabled = true;
              const nativeRes = await this._tryNativeAdBreak(gameName);
              if (nativeRes && nativeRes.handled) {
                this._hasShownOnce = true;
                this._closeOverlay();
                resolve({ proceed: true });
                return;
              }
              renderCountdownAdView();
            });
          }

          if (paidBtn) {
            paidBtn.addEventListener("click", () => {
              if (window.AlMaidanPaymentModal && typeof window.AlMaidanPaymentModal.open === "function") {
                this._closeOverlay();
                window.AlMaidanPaymentModal.open({
                  onClosed: () => {
                    resolve({ proceed: false });
                  }
                });
              } else {
                renderCountdownAdView();
              }
            });
          }
        };

        const renderCountdownAdView = () => {
          this._clearTimer();
          let secondsLeft = COUNTDOWN_SECONDS;

          overlay.innerHTML = `
            <div class="ad-interstitial-card">
              <div class="ad-interstitial-top">
                <span class="ad-interstitial-badge">إعلان • تعليلة</span>
                <span id="ad-countdown-pill" class="ad-countdown-pill">سيبدأ اللعب خلال <strong>${secondsLeft}</strong> ثوانٍ</span>
              </div>

              <div class="ad-interstitial-header">
                <h2 id="ad-interstitial-title" class="ad-interstitial-title">استعد للانطلاق في «${safeLabel}» 🎯</h2>
                <p class="ad-interstitial-sub">استراحة قصيرة لدعم استمرار المنصة مجاناً للجميع</p>
              </div>

              <div class="ad-slot" id="ad-interstitial-slot" data-ad-slot="interstitial" aria-label="مساحة إعلانية">
                <div class="ad-slot-placeholder">
                  <span class="ad-slot-icon" aria-hidden="true">🏟️</span>
                  <strong class="ad-slot-brand">منصة تعليلة للألعاب الجماعية</strong>
                  <span class="ad-slot-note">تحدّى أصدقاءك في التحدي الثقافي، برا السالفة، مافيا، وتحدي الجمهور</span>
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

          const continueBtn = overlay.querySelector("#btn-ad-continue");
          const pillEl = overlay.querySelector("#ad-countdown-pill");
          const fillEl = overlay.querySelector("#ad-progress-fill");

          requestAnimationFrame(() => {
            if (fillEl) fillEl.style.width = `${Math.round((0.2 / COUNTDOWN_SECONDS) * 100)}%`;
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

          if (continueBtn) {
            continueBtn.addEventListener("click", () => {
              if (secondsLeft > 0) return;
              this._hasShownOnce = true;
              this._closeOverlay();
              resolve({ proceed: true });
            });
          }
        };

        overlay.hidden = false;
        overlay.classList.add("open");
        overlay.setAttribute("aria-hidden", "false");
        renderChoiceView();
      });
    }

    /**
     * يعرض الإعلان الفاصل قبل بدء أي لعبة أو طور جديد فقط عند توفر window.adBreak فعلياً
     * مع إعفاء أول مباراة في الجلسة (Zero-Friction Luxury Entry)
     */
    async showBeforeGame({ gameName = "تعليلة", onContinue = null } = {}) {
      if (this._isOpen) {
        if (typeof onContinue === "function") onContinue();
        return true;
      }

      // 0) احترام مفتاح التحكم الفوري بإيقاف الإعلانات من لوحة الإدارة (config/siteSettings/adsEnabled)
      if (
        window.AlMaidanPlatform &&
        typeof window.AlMaidanPlatform.getSiteSettings === "function" &&
        window.AlMaidanPlatform.getSiteSettings().adsEnabled === false
      ) {
        if (typeof onContinue === "function") onContinue();
        return true;
      }

      // 1) إذا لم تكن window.adBreak متاحة وفعّالة: دخول فوري بدون أي نافذة منبثقة أو عدّاد مزيف
      if (typeof window.adBreak !== "function") {
        this._firstGamePlayed = true;
        try {
          if (window.sessionStorage) {
            window.sessionStorage.setItem(FIRST_GAME_SESSION_KEY, "1");
          }
        } catch (_e) {}
        if (typeof onContinue === "function") onContinue();
        return true;
      }

      // 2) إعفاء أول مباراة في الجلسة من الإعلان الفاصل عبر sessionStorage حتى يدخل اللاعب للّعب فوراً
      let isFirstGameInSession = !this._firstGamePlayed;
      try {
        if (window.sessionStorage) {
          isFirstGameInSession = window.sessionStorage.getItem(FIRST_GAME_SESSION_KEY) !== "1";
          if (isFirstGameInSession) {
            window.sessionStorage.setItem(FIRST_GAME_SESSION_KEY, "1");
          }
        }
      } catch (_e) {}
      this._firstGamePlayed = true;

      if (isFirstGameInSession) {
        if (typeof onContinue === "function") onContinue();
        return true;
      }

      // 3) التحقق من وجود رصيد ألعاب مدفوعة (unlockedGames > 0)
      if (window.AlMaidanPlatform && window.AlMaidanPlatform.getUnlockedGames() > 0) {
        const res = await window.AlMaidanPlatform.consumeOneUnlockedGame();
        if (res && res.ok) {
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
            window.SeenJeemHostBridge.showToast(
              `💎 لعب بدون إعلانات! الرصيد المتبقي: ${res.remaining} لعبة`,
              "success"
            );
          }
          if (typeof onContinue === "function") onContinue();
          return true;
        }
      }

      // 4) استدعاء الإعلان الأصلي (window.adBreak) مباشرة في المباريات اللاحقة دون عدّاد مزيف
      this._isOpen = true;
      try {
        const nativeRes = await this._tryNativeAdBreak(gameName);
        if (nativeRes && nativeRes.handled) {
          this._hasShownOnce = true;
        }
      } catch (_err) {
        // استمرار سلس إلى اللعبة في حال تعذّر الإعلان
      } finally {
        this._closeOverlay();
      }

      if (typeof onContinue === "function") {
        onContinue();
      }
      return true;
    }
  }

  window.AlMaidanFriendlyError = formatFriendlyError;
  window.AdInterstitialModal = new AdInterstitialController();
})();
