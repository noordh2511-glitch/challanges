/**
 * شاشة تطبيق التلفزيون المستقلة «تعليلة TV» (/tv أو ?mode=tv) — المرحلة الأولى (Phase 1)
 * - مصمّمة بدقة لشاشات التلفزيون 16:9 (1920×1080) مع منطقة أمان 4% 5% وخطوط عربية ضخمة عالية التباين
 * - تتجاوز بوابة تسجيل الدخول بالكامل وتخفي شريط التنقل وزر التبليغ العائم
 * - دعم كامل لريموت التلفزيون (D-Pad: ArrowUp/Down/Left/Right, Enter, Backspace) مع إطار تركيز ذهبي واضح
 * - ربط مزدوج: كود 4 أرقام + QR فوري (https://meedanplay.app/?pairTV={code}) أو لوحة مفاتيح لإدخال كود غرفة جاهزة
 * - محرك صوت Web Audio على التلفزيون يشغّل المؤثرات تلقائياً فور تغيّر sfx.ts في Firebase
 * - شاشات بث احترافية للعبتي المرحلة الأولى: «تحدي الجمهور» و«التحدي الثقافي (سين جيم)»
 */
(function () {
  "use strict";

  const KEYPAD_ROWS = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"],
    ["K", "L", "M", "N", "O", "P", "Q", "R", "S", "T"],
    ["U", "V", "W", "X", "Y", "Z", "BACK", "CLEAR", "GO", "CLOSE"]
  ];

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSpacedCode(code) {
    return String(code || "----")
      .split("")
      .map((ch) => `<span class="ttv-code-digit">${escapeHtml(ch)}</span>`)
      .join("");
  }

  function getGoldenCrescentLogoSvg() {
    return `
      <svg class="ttv-crescent-svg" viewBox="0 0 64 64" width="58" height="58" aria-hidden="true">
        <defs>
          <linearGradient id="ttvGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fef08a" />
            <stop offset="50%" stop-color="#fbbf24" />
            <stop offset="100%" stop-color="#d97706" />
          </linearGradient>
        </defs>
        <path fill="url(#ttvGoldGrad)" d="M40.5 8.5C27.2 8.5 16.5 19.2 16.5 32.5S27.2 56.5 40.5 56.5c4.8 0 9.3-1.4 13-3.9-2.8.8-5.8 1-8.8.4-11.2-2.2-18.5-13-16.3-24.2 1.6-8.1 7.8-14.4 15.8-16.2-1.2-.1-2.4-.1-3.7-.1z"/>
        <circle cx="46" cy="21" r="3.4" fill="#fef08a"/>
        <circle cx="52.5" cy="30" r="2.1" fill="#fde68a" opacity="0.85"/>
      </svg>
    `;
  }

  class TaaleelahTvView {
    constructor() {
      this.root = null;
      this.code = "";
      this.pairUrl = "";
      this.connected = false;
      this.loading = true;
      this.errorMessage = "";
      this.session = null;
      this.keypadOpen = false;
      this.keypadValue = "";
      this.keypadBusy = false;
      this.keypadError = "";

      this.soundEnabled = false;
      this._audioCtx = null;
      this._lastSfxTs = 0;

      this._strikeOverlayCount = 0;
      this._strikeOverlayTimer = null;
      this._prevStrikes = 0;
      this._prevRoundKey = "";

      this._timerRaf = null;
      this._qrCache = new Map();
      this._keyListener = null;
      this._lastFocusedId = "";
    }

    init() {
      this.root = document.getElementById("taaleelah-tv-root");
      if (!this.root) return;

      // تجاوز بوابة التسجيل وإخفاء كل واجهات الهاتف/المتصفح
      document.documentElement.classList.add("is-tv-route");
      document.documentElement.classList.remove("auth-gate-locked", "game-lock");
      document.body.classList.add("is-taaleelah-tv-mode", "is-player-view");
      document.body.classList.remove("game-lock", "is-stage16x9-active");

      const authGate = document.getElementById("auth-gate-screen");
      if (authGate) {
        authGate.hidden = true;
        authGate.setAttribute("data-state", "bypassed");
      }
      const setupScreen = document.getElementById("setup-screen");
      const gameScreen = document.getElementById("game-screen");
      if (setupScreen) {
        setupScreen.classList.remove("active");
        setupScreen.hidden = true;
      }
      if (gameScreen) {
        gameScreen.classList.remove("active");
        gameScreen.hidden = true;
      }
      const floatingBug = document.getElementById("btn-floating-bug-report");
      if (floatingBug) floatingBug.hidden = true;

      this.root.hidden = false;
      this.root.setAttribute("aria-hidden", "false");
      document.title = "تعليلة TV | شاشة العرض للتلفزيون";

      // طلب إبقاء شاشة التلفزيون مستيقظة
      if (window.SeenJeemWakeLock && typeof window.SeenJeemWakeLock.request === "function") {
        try {
          window.SeenJeemWakeLock.request();
        } catch (_e) {}
      }

      this._bindGlobalDpad();
      window.addEventListener("pagehide", () => {
        this._stopTimerLoop();
        if (window.TaaleelahTvSync) window.TaaleelahTvSync.disconnectTv();
      });

      this._render();
      this._startFreshSession();
    }

    async _startFreshSession() {
      const sync = window.TaaleelahTvSync;
      if (!sync || !sync.isConfigured()) {
        this.loading = false;
        this.errorMessage = "إعدادات Firebase غير مفعّلة على هذا الجهاز.";
        this._render();
        return;
      }
      this.loading = true;
      this.errorMessage = "";
      this.keypadOpen = false;
      this._render();

      try {
        const res = await sync.createTvSession({
          onSessionUpdate: (doc) => this._handleSessionUpdate(doc),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            this._updateConnectionPillOnly();
          }
        });
        this.code = res.code;
        this.pairUrl = res.pairUrl;
        this.session = res.session;
        this.loading = false;
        this._render();
      } catch (err) {
        this.loading = false;
        this.errorMessage = (err && err.message) || "تعذّر إنشاء جلسة التلفزيون، يرجى المحاولة مجدداً.";
        this._render();
      }
    }

    async _attachToRoomCode(rawCode) {
      const sync = window.TaaleelahTvSync;
      if (!sync) return;
      const clean = sync.normalizeSessionCode(rawCode);
      if (clean.length < 4) {
        this.keypadError = "أدخل 4 أحرف أو أرقام على الأقل.";
        this._render();
        return;
      }
      this.keypadBusy = true;
      this.keypadError = "";
      this._render();

      try {
        const res = await sync.attachTvToExistingCode(clean, {
          onSessionUpdate: (doc) => this._handleSessionUpdate(doc),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            this._updateConnectionPillOnly();
          }
        });
        this.code = res.code;
        this.pairUrl = res.pairUrl;
        this.keypadBusy = false;
        this.keypadOpen = false;
        this.keypadValue = "";
        this._render();
      } catch (err) {
        this.keypadBusy = false;
        this.keypadError = (err && err.message) || "تعذّر الاتصال بالكود المطلوب.";
        this._render();
      }
    }

    _handleSessionUpdate(doc) {
      if (!doc || typeof doc !== "object") return;
      this.session = doc;

      // 1) تشغيل المؤثرات الصوتية على سماعات التلفزيون فور تغيّر sfx.ts
      if (doc.sfx && doc.sfx.type && Number(doc.sfx.ts) > this._lastSfxTs) {
        const isFirstLoadOldSfx = this._lastSfxTs === 0 && Date.now() - Number(doc.sfx.ts) > 4000;
        this._lastSfxTs = Number(doc.sfx.ts);
        if (!isFirstLoadOldSfx) {
          this._playTvSfx(doc.sfx.type);
          if (doc.sfx.type === "wrong" && doc.gameId === "audience-challenge") {
            const p = (doc.displayState && doc.displayState.payload) || {};
            const count = Math.max(1, Math.min(3, Number(p.strikes) || 1));
            this._flashStrikeOverlay(count);
          }
        }
      }

      // 2) اكتشاف زيادة الأخطاء (X) في تحدي الجمهور لتفعيل طبقة X الحمراء الضخمة
      if (doc.gameId === "audience-challenge" && doc.displayState && doc.displayState.payload) {
        const p = doc.displayState.payload;
        const rk = String(p.roundKey || "");
        const strikes = Number(p.strikes) || 0;
        if (rk !== this._prevRoundKey) {
          this._prevRoundKey = rk;
          this._prevStrikes = strikes;
        } else if (strikes > this._prevStrikes) {
          this._prevStrikes = strikes;
          this._flashStrikeOverlay(Math.max(1, Math.min(3, strikes)));
        } else {
          this._prevStrikes = strikes;
        }
      }

      this._render();
      this._syncTimerLoop();
    }

    _flashStrikeOverlay(count) {
      if (this._strikeOverlayTimer) clearTimeout(this._strikeOverlayTimer);
      this._strikeOverlayCount = Math.max(1, Math.min(3, Number(count) || 1));
      this._render();
      this._strikeOverlayTimer = setTimeout(() => {
        this._strikeOverlayCount = 0;
        this._strikeOverlayTimer = null;
        this._render();
      }, 1350);
    }

    _updateConnectionPillOnly() {
      const pill = document.getElementById("ttv-conn-pill");
      if (!pill) return;
      pill.className = `ttv-conn-pill ${this.connected ? "is-on" : "is-off"}`;
      pill.textContent = this.connected ? "🟢 متصل مباشر" : "🟡 جاري الاتصال...";
    }

    /* =========================================================
       محرك الصوت على التلفزيون (Web Audio API TV Sound Engine)
       ========================================================= */
    _ensureAudioUnlocked() {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx && !this._audioCtx) {
          this._audioCtx = new Ctx();
        }
        if (this._audioCtx && this._audioCtx.state === "suspended") {
          this._audioCtx.resume().catch(() => {});
        }
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
          window.SeenJeemAudio.setMuted(false, false);
        }
      } catch (_err) {}
    }

    toggleTvSound() {
      this.soundEnabled = !this.soundEnabled;
      if (this.soundEnabled) {
        this._ensureAudioUnlocked();
        this._playTvSfx("correct");
      } else if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
        window.SeenJeemAudio.setMuted(true, false);
      }
      this._render();
    }

    _playToneFallback(freq, duration = 0.18, type = "sine", vol = 0.16, delay = 0, freqEnd = null) {
      try {
        if (!this._audioCtx) return;
        const ctx = this._audioCtx;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch (_err) {}
    }

    _playTvSfx(type) {
      if (!this.soundEnabled) return;
      this._ensureAudioUnlocked();
      const eng = window.SeenJeemAudio;
      if (eng) {
        if (type === "buzzer" && typeof eng.playFeudBuzzer === "function") return eng.playFeudBuzzer();
        if (type === "buzzer" && typeof eng.playBuzzerWin === "function") return eng.playBuzzerWin();
        if (type === "correct" && typeof eng.playFeudDing === "function") return eng.playFeudDing();
        if (type === "correct" && typeof eng.playTestChime === "function") return eng.playTestChime();
        if (type === "wrong" && typeof eng.playFeudStrikeX === "function") return eng.playFeudStrikeX();
        if (type === "wrong" && typeof eng.playNoScore === "function") return eng.playNoScore();
        if (type === "tick" && typeof eng.playTick === "function") return eng.playTick(true);
        if (type === "win" && typeof eng.playVictory === "function") return eng.playVictory();
        if (type === "reveal" && typeof eng.playReveal === "function") return eng.playReveal();
      }
      // بديل Web Audio فوري إذا لم تكن وحدة الصوت جاهزة
      if (type === "buzzer") {
        this._playToneFallback(520, 0.25, "sawtooth", 0.16, 0, 740);
      } else if (type === "correct") {
        this._playToneFallback(523.25, 0.14, "triangle", 0.16, 0);
        this._playToneFallback(783.99, 0.22, "sine", 0.18, 0.09);
      } else if (type === "wrong") {
        this._playToneFallback(180, 0.34, "sawtooth", 0.2, 0, 110);
      } else if (type === "tick") {
        this._playToneFallback(880, 0.06, "triangle", 0.12, 0);
      } else if (type === "reveal") {
        this._playToneFallback(440, 0.15, "sine", 0.14, 0, 660);
      } else if (type === "win") {
        this._playToneFallback(523.25, 0.16, "triangle", 0.18, 0);
        this._playToneFallback(659.25, 0.16, "triangle", 0.18, 0.12);
        this._playToneFallback(783.99, 0.18, "triangle", 0.18, 0.24);
        this._playToneFallback(1046.5, 0.38, "sine", 0.2, 0.36);
      }
    }

    /* =========================================================
       محرك تنقّل ريموت التلفزيون (D-Pad Spatial Navigation)
       ========================================================= */
    _getFocusables() {
      if (!this.root) return [];
      return Array.from(this.root.querySelectorAll("[data-tv-focusable]:not([disabled])")).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
    }

    _focusElement(el) {
      if (!el) return;
      this.root.querySelectorAll(".is-tv-focused").forEach((n) => n.classList.remove("is-tv-focused"));
      el.classList.add("is-tv-focused");
      this._lastFocusedId = el.id || el.dataset.tvFocusId || "";
      try {
        el.focus({ preventScroll: true });
      } catch (_err) {
        el.focus();
      }
    }

    _ensureInitialFocus() {
      const items = this._getFocusables();
      if (items.length === 0) return;
      if (this._lastFocusedId) {
        const prev = items.find((el) => el.id === this._lastFocusedId || el.dataset.tvFocusId === this._lastFocusedId);
        if (prev) {
          this._focusElement(prev);
          return;
        }
      }
      this._focusElement(items[0]);
    }

    _moveDpad(direction) {
      const items = this._getFocusables();
      if (items.length === 0) return;
      const active = document.activeElement && this.root.contains(document.activeElement) ? document.activeElement : null;
      if (!active || !items.includes(active)) {
        this._focusElement(items[0]);
        return;
      }

      const cur = active.getBoundingClientRect();
      const cx = cur.left + cur.width / 2;
      const cy = cur.top + cur.height / 2;

      let best = null;
      let bestScore = Infinity;

      items.forEach((cand) => {
        if (cand === active) return;
        const r = cand.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const dx = x - cx;
        const dy = y - cy;

        let primary = 0;
        let secondary = 0;
        if (direction === "ArrowUp") {
          if (dy >= -6) return;
          primary = -dy;
          secondary = Math.abs(dx);
        } else if (direction === "ArrowDown") {
          if (dy <= 6) return;
          primary = dy;
          secondary = Math.abs(dx);
        } else if (direction === "ArrowLeft") {
          if (dx >= -6) return;
          primary = -dx;
          secondary = Math.abs(dy);
        } else if (direction === "ArrowRight") {
          if (dx <= 6) return;
          primary = dx;
          secondary = Math.abs(dy);
        }

        const score = primary + secondary * 2.2;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      });

      if (best) {
        this._focusElement(best);
      } else {
        // التفاف سلس عند نهاية الصف/العمود
        const idx = items.indexOf(active);
        const step = direction === "ArrowDown" || direction === "ArrowRight" ? 1 : -1;
        this._focusElement(items[(idx + step + items.length) % items.length]);
      }
    }

    _bindGlobalDpad() {
      if (this._keyListener) window.removeEventListener("keydown", this._keyListener);
      this._keyListener = (e) => {
        if (!this.root || this.root.hidden) return;
        const key = e.key;

        if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
          e.preventDefault();
          this._moveDpad(key);
          return;
        }

        if (key === "Enter" || key === " " || key === "Select") {
          const active = document.activeElement;
          if (active && this.root.contains(active) && active.hasAttribute("data-tv-focusable")) {
            e.preventDefault();
            active.click();
          } else {
            this._ensureInitialFocus();
          }
          return;
        }

        if (key === "Backspace" || key === "Escape") {
          if (this.keypadOpen) {
            e.preventDefault();
            if (key === "Backspace" && this.keypadValue.length > 0) {
              this.keypadValue = this.keypadValue.slice(0, -1);
              this.keypadError = "";
              this._render();
            } else {
              this.keypadOpen = false;
              this.keypadError = "";
              this._render();
            }
          }
          return;
        }

        // دعم الكتابة المباشرة عبر الكيبورد عند فتح لوحة الكود
        if (this.keypadOpen && /^[a-zA-Z0-9]$/.test(key) && this.keypadValue.length < 6) {
          e.preventDefault();
          this.keypadValue += key.toUpperCase();
          this.keypadError = "";
          this._render();
        }
      };
      window.addEventListener("keydown", this._keyListener);
    }

    /* =========================================================
       مؤقّت التحدي الثقافي البصري (محلي بدقة عالية بدون كتابات Firebase)
       ========================================================= */
    _stopTimerLoop() {
      if (this._timerRaf) {
        cancelAnimationFrame(this._timerRaf);
        this._timerRaf = null;
      }
    }

    _syncTimerLoop() {
      this._stopTimerLoop();
      const s = this.session;
      if (!s || s.gameId !== "trivia" || !s.displayState) return;
      const sc = s.displayState.screen;
      const p = s.displayState.payload || {};
      const qv = p.questionView || p;
      const timer = qv && qv.timer;
      if ((sc !== "question" && sc !== "reveal") || !timer || timer.status !== "running" || !timer.endAtMs) {
        return;
      }

      const tick = () => {
        const barEl = document.getElementById("ttv-trivia-timer-fill");
        const numEl = document.getElementById("ttv-trivia-timer-num");
        if (!barEl || !numEl) {
          this._timerRaf = null;
          return;
        }
        const total = Math.max(1, Number(timer.totalSeconds) || 60);
        const remMs = Math.max(0, Number(timer.endAtMs) - Date.now());
        const remSec = Math.ceil(remMs / 1000);
        const pct = Math.max(0, Math.min(100, (remMs / (total * 1000)) * 100));
        barEl.style.width = `${pct.toFixed(2)}%`;
        barEl.classList.toggle("is-urgent", remSec <= 10);
        numEl.textContent = `${remSec}`;
        numEl.classList.toggle("is-urgent", remSec <= 10);
        if (remMs > 0) {
          this._timerRaf = requestAnimationFrame(tick);
        } else {
          this._timerRaf = null;
        }
      };
      this._timerRaf = requestAnimationFrame(tick);
    }

    _getQrSvg(url, size = 270) {
      if (!url || !window.SeenJeemQR) return "";
      const key = `${url}|${size}`;
      if (!this._qrCache.has(key)) {
        this._qrCache.set(
          key,
          window.SeenJeemQR.toSVG(url, { size, margin: 3, ariaLabel: `QR ربط تعليلة TV ${this.code}` })
        );
      }
      return this._qrCache.get(key);
    }

    /* =========================================================
       رسم الشاشات (Landing / Keypad / Lobby / Audience Challenge / Trivia)
       ========================================================= */
    _renderTopBarHtml() {
      const s = this.session || {};
      const showRoomBadge = Boolean(this.code);
      return `
        <header class="ttv-topbar">
          <div class="ttv-brand-lockup">
            ${getGoldenCrescentLogoSvg()}
            <div class="ttv-brand-copy">
              <strong class="ttv-brand-title">تعليلة <span>TV</span></strong>
              <span class="ttv-brand-sub">شاشة العرض التلفزيوني التفاعلي</span>
            </div>
          </div>

          <div class="ttv-topbar-controls">
            ${
              showRoomBadge
                ? `<div class="ttv-session-pill">📺 كود الشاشة: <strong>${escapeHtml(this.code)}</strong></div>`
                : ""
            }
            <span id="ttv-conn-pill" class="ttv-conn-pill ${this.connected ? "is-on" : "is-off"}">
              ${this.connected ? "🟢 متصل مباشر" : "🟡 جاري الاتصال..."}
            </span>
            <button
              type="button"
              id="ttv-btn-sound-toggle"
              class="ttv-dpad-btn ttv-sound-btn${this.soundEnabled ? " is-sound-on" : ""}"
              data-tv-focusable="true"
              data-tv-focus-id="sound-toggle"
            >
              ${this.soundEnabled ? "🔊 الصوت مفعّل" : "🔇 تفعيل الصوت للتلفزيون"}
            </button>
            ${
              s.status === "playing" || s.status === "paired"
                ? `<button type="button" id="ttv-btn-new-session" class="ttv-dpad-btn ttv-ghost-btn" data-tv-focusable="true" data-tv-focus-id="new-session">🔄 شاشة جديدة</button>`
                : ""
            }
          </div>
        </header>
      `;
    }

    _renderKeypadOverlayHtml() {
      if (!this.keypadOpen) return "";
      return `
        <div class="ttv-keypad-overlay" role="dialog" aria-modal="true" aria-label="أدخل كود غرفة جاهزة">
          <div class="ttv-keypad-card">
            <div class="ttv-keypad-head">
              <h2>⌨️ أدخل كود غرفة جاهزة</h2>
              <p>استخدم أسهم ريموت التلفزيون لإدخال كود الغرفة (مثل <strong>SUPC</strong> أو <strong>4829</strong>)</p>
            </div>
            <div class="ttv-keypad-display" aria-live="polite">
              ${escapeHtml(this.keypadValue || "____")}
            </div>
            ${this.keypadError ? `<div class="ttv-keypad-error">⚠️ ${escapeHtml(this.keypadError)}</div>` : ""}
            <div class="ttv-keypad-grid">
              ${KEYPAD_ROWS.map((row) =>
                row
                  .map((k) => {
                    let label = k;
                    let cls = "ttv-dpad-btn ttv-key-btn";
                    if (k === "BACK") {
                      label = "⌫ مسح";
                      cls += " is-action";
                    } else if (k === "CLEAR") {
                      label = "تفريغ";
                      cls += " is-action";
                    } else if (k === "GO") {
                      label = this.keypadBusy ? "⏳..." : "✅ اتصال";
                      cls += " is-confirm";
                    } else if (k === "CLOSE") {
                      label = "⬅️ رجوع";
                      cls += " is-cancel";
                    }
                    return `<button type="button" class="${cls}" data-tv-focusable="true" data-tv-focus-id="key-${k}" data-ttv-key="${k}" ${this.keypadBusy ? "disabled" : ""}>${label}</button>`;
                  })
                  .join("")
              ).join("")}
            </div>
          </div>
        </div>
      `;
    }

    _renderLandingHtml() {
      const qrSvg = this.pairUrl ? this._getQrSvg(this.pairUrl, 270) : "";
      return `
        <main class="ttv-landing-stage">
          <div class="ttv-landing-grid">
            <section class="ttv-pair-card ttv-pair-primary">
              <div class="ttv-step-pill">الطريقة الأسرع • امسح أو أدخل الكود</div>
              <h1 class="ttv-hero-heading">اربط هاتفك بالتلفزيون في ثانيتين!</h1>
              <p class="ttv-hero-desc">
                امسح رمز <strong>QR</strong> بكاميرا هاتفك، أو افتح <strong>meedanplay.app</strong> واختر «📺 عرض على التلفزيون» ثم أدخل الكود:
              </p>
              <div class="ttv-big-code-box" aria-label="كود الربط ${escapeHtml(this.code)}">
                ${this.loading ? `<span class="ttv-code-loading">⏳ جاري توليد الكود...</span>` : formatSpacedCode(this.code)}
              </div>
              ${this.errorMessage ? `<div class="ttv-error-banner">⚠️ ${escapeHtml(this.errorMessage)}</div>` : ""}
              <div class="ttv-landing-actions">
                <button
                  type="button"
                  id="ttv-btn-open-keypad"
                  class="ttv-dpad-btn ttv-primary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="open-keypad"
                >
                  ⌨️ أدخل كود غرفة جاهزة
                </button>
                <button
                  type="button"
                  id="ttv-btn-refresh-code"
                  class="ttv-dpad-btn ttv-secondary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="refresh-code"
                >
                  🔄 توليد كود جديد
                </button>
              </div>
            </section>

            <section class="ttv-pair-card ttv-pair-qr-panel">
              <div class="ttv-qr-frame">
                ${qrSvg || `<div class="ttv-qr-placeholder">⏳</div>`}
              </div>
              <div class="ttv-qr-caption">
                <strong>📱 امسح الرمز للربط الفوري</strong>
                <span>${escapeHtml(this.pairUrl || "https://meedanplay.app/?pairTV=...")}</span>
              </div>
              <div class="ttv-games-badges">
                <span>🎤 تحدي الجمهور</span>
                <span>🎯 التحدي الثقافي (سين جيم)</span>
              </div>
            </section>
          </div>
        </main>
      `;
    }

    _renderPairedLobbyHtml(session) {
      const hostName = session.hostName || "المقدم";
      const gameLabel =
        session.gameId === "audience-challenge"
          ? "🎤 تحدي الجمهور"
          : session.gameId === "trivia"
            ? "🎯 التحدي الثقافي (سين جيم)"
            : "جاري اختيار اللعبة من هاتف المقدم...";

      return `
        <main class="ttv-lobby-stage">
          <div class="ttv-lobby-card">
            <div class="ttv-lobby-pulse">📺</div>
            <div class="ttv-connected-tag">🟢 تم الربط بنجاح مع هاتف المقدم</div>
            <h1 class="ttv-lobby-title">أهلاً يا ${escapeHtml(hostName)}!</h1>
            <p class="ttv-lobby-sub">${escapeHtml(gameLabel)}</p>
            <div class="ttv-lobby-hint">
              ستبدأ الشاشة بالعرض التلقائي فور انطلاق الجولة من الهاتف • الإجابات السرية محمية بالكامل 🔒
            </div>
          </div>
        </main>
      `;
    }

    /* =========================================================
       1) مسرح «تحدي الجمهور» للتلفزيون (Audience Challenge TV Stage)
       ========================================================= */
    _renderAudienceChallengeStage(session) {
      const ds = session.displayState || {};
      const screen = ds.screen || "board";
      const p = ds.payload || {};
      const teamNames = Array.isArray(p.teamNames) && p.teamNames.length >= 2 ? p.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(p.scores) && p.scores.length >= 2 ? p.scores : [0, 0];
      const mult = Number(p.multiplier) || 1;
      const spotTeam = p.phase === "steal" ? p.stealTeamIdx : p.activeTeamIdx;

      const strikeOverlay =
        this._strikeOverlayCount > 0
          ? `<div class="ttv-strike-overlay" aria-live="assertive"><div class="ttv-strike-x-massive">${"✕".repeat(this._strikeOverlayCount)}</div></div>`
          : "";

      if (screen === "winner") {
        const isDraw = scores[0] === scores[1];
        const winIdx = scores[0] >= scores[1] ? 0 : 1;
        return `
          <main class="ttv-game-stage ttv-winner-stage">
            <div class="ttv-winner-trophy">🏆</div>
            <div class="ttv-phase-pill">نهاية تحدي الجمهور</div>
            <h1 class="ttv-winner-headline">
              ${isDraw ? "🤝 تعادل مثير بين الفريقين!" : `مبروك الفوز لـ «${escapeHtml(teamNames[winIdx])}»!`}
            </h1>
            <div class="ttv-winner-scores-grid">
              <div class="ttv-winner-card is-team-0${!isDraw && winIdx === 0 ? " is-champ" : ""}">
                <span>🔵 ${escapeHtml(teamNames[0])}</span>
                <strong>${scores[0]}</strong>
              </div>
              <div class="ttv-winner-card is-team-1${!isDraw && winIdx === 1 ? " is-champ" : ""}">
                <span>🟠 ${escapeHtml(teamNames[1])}</span>
                <strong>${scores[1]}</strong>
              </div>
            </div>
          </main>
        `;
      }

      if (screen === "fast-money" && p.fastMoney) {
        const fm = p.fastMoney;
        const target = Number(fm.target) || 200;
        const total = Number(fm.visibleTotal) || 0;
        const pct = Math.min(100, Math.round((total / target) * 100));
        const qs = Array.isArray(fm.questions) ? fm.questions : [];
        const p1 = Array.isArray(fm.p1Answers) ? fm.p1Answers : [];
        const p2 = Array.isArray(fm.p2Answers) ? fm.p2Answers : [];

        return `
          <main class="ttv-game-stage ttv-ff-fm-stage">
            ${fm.duplicateFlash ? `<div class="ttv-strike-overlay"><div class="ttv-dup-massive">🔁 إجابة مكررة!</div></div>` : ""}
            <div class="ttv-fm-header">
              <div>
                <div class="ttv-phase-pill">⚡ الجولة السريعة (Fast Money) — ${escapeHtml(fm.teamName || "")}</div>
                <h1 class="ttv-fm-heading">${fm.subPhase === "p1" ? "دور اللاعب الأول" : fm.subPhase === "p2" ? "دور اللاعب الثاني (إجابات الأول مخفية 🙈)" : "الكشف الحماسي نحو 200 نقطة!"}</h1>
              </div>
              <div class="ttv-fm-meters">
                ${fm.subPhase !== "reveal" ? `<div class="ttv-fm-clock${(fm.timeLeft || 0) <= 5 ? " is-urgent" : ""}"><span>الوقت</span><strong>${fm.timeLeft || 0}</strong></div>` : ""}
                <div class="ttv-fm-total${total >= target ? " is-won" : ""}"><span>المجموع / ${target}</span><strong>${total}</strong></div>
              </div>
            </div>
            <div class="ttv-fm-progress-track"><div class="ttv-fm-progress-fill" style="width:${pct}%"></div></div>
            <div class="ttv-fm-rows">
              ${qs
                .map((_q, i) => {
                  const a1 = p1[i] || {};
                  const a2 = p2[i] || {};
                  return `
                    <div class="ttv-fm-row${fm.activeQIdx === i && fm.subPhase !== "reveal" ? " is-active" : ""}">
                      <div class="ttv-fm-cell${a1.revealed ? " is-shown" : ""}">
                        <span>${a1.revealed ? escapeHtml(a1.text || "—") : fm.subPhase === "p2" ? "🙈 مخفية" : "••••••"}</span>
                        <strong>${a1.revealed ? a1.points : "—"}</strong>
                      </div>
                      <div class="ttv-fm-idx">#${i + 1}</div>
                      <div class="ttv-fm-cell${a2.revealed ? " is-shown" : ""}">
                        <span>${a2.revealed ? escapeHtml(a2.text || "—") : "••••••"}</span>
                        <strong>${a2.revealed ? a2.points : "—"}</strong>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </main>
        `;
      }

      const answers = Array.isArray(p.answers) ? p.answers : [];
      const bw = p.buzzWinner || null;
      const isSteal = p.phase === "steal";
      const strikes = Number(p.strikes) || 0;
      const multBadge =
        mult === 3 ? "🔥 ×3" : mult === 2 ? "⚡ ×2" : `الجولة ${p.roundNumber || 1} / ${p.totalRounds || 4}`;

      return `
        <main class="ttv-game-stage ttv-ff-stage${isSteal ? " is-steal" : ""}">
          ${strikeOverlay}

          <section class="ttv-ff-scoreboard">
            <div class="ttv-team-pillar is-team-0${spotTeam === 0 ? " is-spotlight" : ""}">
              <span class="ttv-team-name">🔵 ${escapeHtml(teamNames[0])}</span>
              <strong class="ttv-team-score">${scores[0]}</strong>
            </div>
            <div class="ttv-pot-pillar">
              <span class="ttv-pot-label">نقاط الجولة</span>
              <strong class="ttv-pot-val">${p.roundPot || 0}</strong>
              <span class="ttv-mult-pill">${multBadge}</span>
            </div>
            <div class="ttv-team-pillar is-team-1${spotTeam === 1 ? " is-spotlight" : ""}">
              <span class="ttv-team-name">🟠 ${escapeHtml(teamNames[1])}</span>
              <strong class="ttv-team-score">${scores[1]}</strong>
            </div>
          </section>

          <section class="ttv-ff-question-bar">
            <h1 class="ttv-ff-question-text">${escapeHtml(p.question || "")}</h1>
            <div class="ttv-strikes-row" aria-label="الأخطاء ${strikes} من 3">
              ${[0, 1, 2].map((i) => `<span class="ttv-strike-box${i < strikes ? " is-hit" : ""}">✕</span>`).join("")}
            </div>
          </section>

          ${
            screen === "faceoff"
              ? bw && bw.name
                ? `<div class="ttv-buzzer-spotlight is-team-${Number(bw.teamIdx ?? bw.team ?? 0)}">
                     <span class="ttv-buzz-ico">🔔</span>
                     <strong>أسرع جرس: ${escapeHtml(bw.name)}</strong>
                     <span>(${escapeHtml(teamNames[Number(bw.teamIdx ?? bw.team ?? 0)])})${bw.reactionMs != null ? ` • ⏱️ ${bw.reactionMs}ms` : ""}</span>
                   </div>`
                : `<div class="ttv-buzzer-open-banner">🔔 مرحلة المواجهة (Face-Off) — الجرس مفتوح الآن!</div>`
              : isSteal
                ? `<div class="ttv-steal-banner">⚡ فرصة السرقة الآن لـ «${escapeHtml(teamNames[p.stealTeamIdx] || "")}» — إجابة واحدة تسرق ${p.roundPot || 0} نقطة!</div>`
                : p.awardedToTeam !== null && p.awardedToTeam !== undefined
                  ? `<div class="ttv-award-banner">🏆 تم منح ${p.roundPot || 0} نقطة إلى «${escapeHtml(teamNames[p.awardedToTeam] || "")}»!</div>`
                  : ""
          }

          <section class="ttv-ff-answers-grid">
            ${answers
              .map((ans, idx) => {
                const isRev = Boolean(ans && ans.revealed && ans.text);
                const pts = isRev && Number.isFinite(Number(ans.points)) ? Number(ans.points) * mult : "";
                return `
                  <div class="ttv-ff-tile${isRev ? " is-revealed" : ""}">
                    <div class="ttv-ff-tile-inner">
                      <div class="ttv-ff-tile-front">
                        <span class="ttv-ff-rank">${Number(ans.rank) || idx + 1}</span>
                        <span class="ttv-ff-hidden-bar"></span>
                      </div>
                      <div class="ttv-ff-tile-back">
                        <span class="ttv-ff-rank is-rev">${Number(ans.rank) || idx + 1}</span>
                        <span class="ttv-ff-ans-text">${isRev ? escapeHtml(ans.text) : ""}</span>
                        <strong class="ttv-ff-ans-pts">${pts}</strong>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </section>
        </main>
      `;
    }

    /* =========================================================
       2) مسرح «التحدي الثقافي / سين جيم» للتلفزيون (Trivia TV Stage)
       ========================================================= */
    _renderTriviaScoreboard(teams, activeTurn) {
      const list = Array.isArray(teams) && teams.length > 0 ? teams : [{ name: "الفريق الأول", score: 0 }, { name: "الفريق الثاني", score: 0 }];
      return `
        <section class="ttv-trivia-scoreboard" style="grid-template-columns: repeat(${Math.min(4, list.length)}, minmax(0, 1fr));">
          ${list
            .map(
              (t, idx) => `
            <div class="ttv-trivia-team-card is-team-${idx % 4}${activeTurn === idx ? " is-active-turn" : ""}">
              <span class="ttv-trivia-team-name">${escapeHtml(t.name || `الفريق ${idx + 1}`)}</span>
              <strong class="ttv-trivia-team-score">${Number(t.score) || 0}</strong>
              ${activeTurn === idx ? `<span class="ttv-turn-chip">🔦 الدور الآن</span>` : ""}
            </div>
          `
            )
            .join("")}
        </section>
      `;
    }

    _renderTriviaStage(session) {
      const ds = session.displayState || {};
      const screen = ds.screen || "board";
      const p = ds.payload || {};
      const teams = Array.isArray(p.teams) ? p.teams : [];
      const activeTurn = Number.isInteger(p.activeTurn) ? p.activeTurn : 0;

      if (screen === "winner") {
        const w = p.winnerView || p;
        const sortedTeams = (Array.isArray(w.teams) ? w.teams : teams).slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
        return `
          <main class="ttv-game-stage ttv-winner-stage">
            <div class="ttv-winner-trophy">🏆</div>
            <div class="ttv-phase-pill">${escapeHtml(w.eyebrow || "مبروك الفوز!")}</div>
            <h1 class="ttv-winner-headline">${escapeHtml(w.title || "نهاية التحدي الثقافي!")}</h1>
            <div class="ttv-winner-scores-grid" style="grid-template-columns: repeat(${Math.min(4, Math.max(2, sortedTeams.length))}, minmax(0, 1fr));">
              ${sortedTeams
                .map(
                  (t, idx) => `
                <div class="ttv-winner-card is-team-${idx % 4}${idx === 0 ? " is-champ" : ""}">
                  <span>${idx === 0 ? "👑 " : ""}${escapeHtml(t.name || `الفريق ${idx + 1}`)}</span>
                  <strong>${Number(t.score) || 0}</strong>
                </div>
              `
                )
                .join("")}
            </div>
          </main>
        `;
      }

      if (screen === "question" || screen === "reveal") {
        const qv = p.questionView || p;
        const isRevealed = Boolean(screen === "reveal" || qv.answerRevealed);
        const timer = qv.timer || {};
        const totalSec = Math.max(1, Number(timer.totalSeconds || qv.timerMax) || 60);
        const remSec =
          timer.status === "running" && timer.endAtMs
            ? Math.max(0, Math.ceil((Number(timer.endAtMs) - Date.now()) / 1000))
            : Math.max(0, Number(timer.remainingSeconds ?? qv.timerRemaining ?? totalSec));
        const pct = Math.max(0, Math.min(100, Math.round((remSec / totalSec) * 100)));
        const clues = Array.isArray(qv.whoAmIRevealedClues) ? qv.whoAmIRevealedClues : [];

        return `
          <main class="ttv-game-stage ttv-trivia-q-stage">
            ${this._renderTriviaScoreboard(teams, activeTurn)}

            <section class="ttv-trivia-q-card">
              <div class="ttv-trivia-q-meta">
                <span class="ttv-cat-badge">${escapeHtml(qv.categoryIcon || "🎯")} ${escapeHtml(qv.categoryName || "التحدي الثقافي")}</span>
                <span class="ttv-pts-badge">${Number(qv.effectivePoints || qv.points) || 200} نقطة${qv.doubleActive ? " • ⚡ 2×" : ""}</span>
                <div class="ttv-trivia-timer-pill">
                  <span>⏱️</span>
                  <strong id="ttv-trivia-timer-num" class="${remSec <= 10 ? "is-urgent" : ""}">${remSec}</strong>
                  <span>ث</span>
                </div>
              </div>

              <div class="ttv-trivia-timer-track">
                <div id="ttv-trivia-timer-fill" class="ttv-trivia-timer-fill${remSec <= 10 ? " is-urgent" : ""}" style="width:${pct}%"></div>
              </div>

              <div class="ttv-trivia-q-body">
                ${
                  qv.questionImage && !isRevealed
                    ? `<div class="ttv-media-box"><img src="${escapeHtml(qv.questionImage)}" alt="" class="ttv-question-img" /></div>`
                    : ""
                }
                <h1 class="ttv-trivia-q-text">
                  ${escapeHtml(qv.questionText || (qv.isCharades ? "🎭 تحدي التمثيل — شاهد الممثّل وخمّن الإجابة!" : ""))}
                </h1>
                ${
                  clues.length > 0
                    ? `<div class="ttv-clues-list">${clues.map((c, i) => `<div class="ttv-clue-item">💡 تلميح ${i + 1}: ${escapeHtml(c)}</div>`).join("")}</div>`
                    : ""
                }
                ${
                  qv.hintRevealed && qv.hintText
                    ? `<div class="ttv-hint-pill">💡 تلميح: ${escapeHtml(qv.hintText)}</div>`
                    : ""
                }
              </div>

              ${
                isRevealed && qv.answerText
                  ? `
                    <div class="ttv-answer-reveal-box">
                      <span class="ttv-answer-reveal-tag">✅ الإجابة الصحيحة</span>
                      <strong class="ttv-answer-reveal-text">${escapeHtml(qv.answerText)}</strong>
                      ${qv.explanationText ? `<p class="ttv-answer-reveal-exp">${escapeHtml(qv.explanationText)}</p>` : ""}
                    </div>
                  `
                  : ""
              }
            </section>
          </main>
        `;
      }

      // شاشة لوحة الفئات والنقاط (Board: 200 / 400 / 600)
      const board = Array.isArray(p.board) ? p.board : [];
      const colsCount = Math.max(1, Math.min(6, board.length || 6));
      return `
        <main class="ttv-game-stage ttv-trivia-board-stage">
          ${this._renderTriviaScoreboard(teams, activeTurn)}

          <section class="ttv-trivia-board-grid" style="grid-template-columns: repeat(${colsCount}, minmax(0, 1fr));">
            ${board
              .map((bc) => {
                const cat = bc.category || {};
                const rightCol = Array.isArray(bc.rightColumn) ? bc.rightColumn : [];
                const leftCol = Array.isArray(bc.leftColumn) ? bc.leftColumn : [];
                return `
                  <div class="ttv-cat-column" style="--ttv-cat-color:${escapeHtml(cat.color || "#38bdf8")}">
                    <div class="ttv-cat-header">
                      <span class="ttv-cat-ico">${escapeHtml(cat.icon || "🎯")}</span>
                      <strong class="ttv-cat-name">${escapeHtml(cat.name || "")}</strong>
                    </div>
                    <div class="ttv-cat-slots-pair">
                      <div class="ttv-cat-slots-col">
                        ${rightCol
                          .map(
                            (s) =>
                              `<div class="ttv-pt-tile${s.played ? " is-played" : ""}">${s.played ? "✓" : Number(s.points) || 200}</div>`
                          )
                          .join("")}
                      </div>
                      <div class="ttv-cat-slots-col">
                        ${leftCol
                          .map(
                            (s) =>
                              `<div class="ttv-pt-tile${s.played ? " is-played" : ""}">${s.played ? "✓" : Number(s.points) || 200}</div>`
                          )
                          .join("")}
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </section>
        </main>
      `;
    }

    _render() {
      if (!this.root) return;
      const s = this.session || {};
      const ds = s.displayState || {};
      const status = s.status || "waiting";

      let contentHtml = "";
      if (status === "waiting" || status === "ended" || !s.code) {
        contentHtml = this._renderLandingHtml();
      } else if (ds.screen === "lobby" || !s.gameId) {
        contentHtml = this._renderPairedLobbyHtml(s);
      } else if (s.gameId === "audience-challenge") {
        contentHtml = this._renderAudienceChallengeStage(s);
      } else if (s.gameId === "trivia") {
        contentHtml = this._renderTriviaStage(s);
      } else {
        contentHtml = this._renderPairedLobbyHtml(s);
      }

      this.root.innerHTML = `
        <div class="ttv-viewport-shell">
          <div class="ttv-safe-stage">
            ${this._renderTopBarHtml()}
            ${contentHtml}
          </div>
          ${this._renderKeypadOverlayHtml()}
        </div>
      `;

      this._bindEvents();
      this._ensureInitialFocus();
    }

    _bindEvents() {
      const soundBtn = document.getElementById("ttv-btn-sound-toggle");
      if (soundBtn) soundBtn.addEventListener("click", () => this.toggleTvSound());

      const openKeypadBtn = document.getElementById("ttv-btn-open-keypad");
      if (openKeypadBtn) {
        openKeypadBtn.addEventListener("click", () => {
          this.keypadOpen = true;
          this.keypadError = "";
          this._lastFocusedId = "key-1";
          this._render();
        });
      }

      const refreshBtn = document.getElementById("ttv-btn-refresh-code");
      if (refreshBtn) refreshBtn.addEventListener("click", () => this._startFreshSession());

      const newSessionBtn = document.getElementById("ttv-btn-new-session");
      if (newSessionBtn) newSessionBtn.addEventListener("click", () => this._startFreshSession());

      this.root.querySelectorAll("[data-ttv-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.ttvKey;
          if (k === "BACK") {
            this.keypadValue = this.keypadValue.slice(0, -1);
            this.keypadError = "";
            this._render();
          } else if (k === "CLEAR") {
            this.keypadValue = "";
            this.keypadError = "";
            this._render();
          } else if (k === "CLOSE") {
            this.keypadOpen = false;
            this.keypadError = "";
            this._lastFocusedId = "open-keypad";
            this._render();
          } else if (k === "GO") {
            this._attachToRoomCode(this.keypadValue);
          } else if (this.keypadValue.length < 6) {
            this.keypadValue += k;
            this.keypadError = "";
            this._render();
          }
        });
      });

      this.root.querySelectorAll("[data-tv-focusable]").forEach((el) => {
        el.addEventListener("focus", () => {
          this.root.querySelectorAll(".is-tv-focused").forEach((n) => n.classList.remove("is-tv-focused"));
          el.classList.add("is-tv-focused");
          this._lastFocusedId = el.id || el.dataset.tvFocusId || "";
        });
      });
    }
  }

  window.TaaleelahTvView = new TaaleelahTvView();
})();
