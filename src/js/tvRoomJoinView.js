/**
 * واجهة الجوال المصاحبة لغرف «تعليلة TV» (?join=XXXX أو ?mode=tv-join أو زر «انضم لشاشة التلفزيون»)
 * -----------------------------------------------------------------------------------------------
 * تضم 3 شاشات سلسة بتصميم RTL مخصص للمس (أزرار ≥ 48px بدون تمرير أفقي):
 * 1) شاشة الانضمام بالكود القصير (4 خانات) مع ملء تلقائي من ?join=XXXX و Auto-Reconnect من localStorage.
 * 2) ريموت المُقدّم الذكي (Host Controller) لأول لاعب ينضم (أو بعد نقل التقديم / الاستلام التلقائي).
 * 3) شاشة جرس السرعة المتزامن للاعبين مع وميض أخضر + اهتزاز للفائز وقفل فوري برسالة «سبقك [الاسم]!».
 */
(function () {
  "use strict";

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  class TaaleelahTvJoinView {
    constructor() {
      this.root = null;
      this.isOpenFlag = false;
      this.standaloneMode = false;

      // حالة نموذج الانضمام
      this.formCode = "";
      this.formName = "";
      this.formTeam = "A";
      this.formRole = "player"; // "player" | "audience"
      this.busy = false;
      this.errorMsg = "";
      this.statusBanner = "";
      this.autoReconnecting = false;

      // حالة الغرفة الحية
      this.joined = false;
      this.roomCode = "";
      this.playerId = "";
      this.playerName = "";
      this.playerTeam = "A";
      this.playerRole = "player"; // "player" | "audience"
      this.connected = false;
      this.room = null;
      this.transport = "firebase";

      // حالة التفاعلات الحية وبطاقة الستوري
      this.reactionCooldownUntil = 0;
      this._reactionCooldownTimer = null;
      this.reactionToast = "";
      this._recapDataUrl = "";
      this._recapSig = "";
      this.recapBusy = false;

      // اختيارات ريموت المُقدّم قبل بدء الجولة
      this.selectedGameId = "trivia";
      this.selectedCategoryId = "all";
      this.selectedDurationSec = 30;
      this.teamANameInput = "الفريق الأول";
      this.teamBNameInput = "الفريق الثاني";
      this.hostSubTab = "remote"; // "remote" | "players"

      // حالة جرس اللاعب وردود الفعل
      this.buzzBusy = false;
      this._lastWinBuzzTs = 0;
      this._winFlashActive = false;
      this._winFlashTimer = null;
      this._wasHost = false;

      this._timerRaf = null;
      this._lastRenderKey = "";
    }

    init(opts = {}) {
      this.standaloneMode = opts.standalone !== false;
      this.open(opts);
    }

    open(opts = {}) {
      this.root = document.getElementById("tv-room-join-root");
      if (!this.root) return;

      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;

      this.isOpenFlag = true;
      this.errorMsg = "";
      this.statusBanner = "";

      if (this.standaloneMode) {
        document.documentElement.classList.remove("auth-gate-locked", "game-lock");
        document.body.classList.add("is-player-view", "is-tv-join-mode");
        const gate = document.getElementById("auth-gate-screen");
        if (gate) {
          gate.hidden = true;
          gate.setAttribute("data-state", "bypassed");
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
        document.title = "تعليلة TV | انضم للغرفة";
      } else {
        document.body.classList.add("is-tv-join-modal-open");
      }

      this.root.hidden = false;
      this.root.setAttribute("aria-hidden", "false");

      // استخراج كود ?join= من الرابط أو من الخيارات
      let urlCode = "";
      try {
        const sp = new URLSearchParams(window.location.search || window.__TAALEELAH_INITIAL_SEARCH__ || "");
        urlCode = sync.normalizeRoomCode(opts.prefillCode || sp.get("join") || sp.get("room") || "");
      } catch (_e) {}

      const saved = sync.loadPlayerSession();
      this.formCode = urlCode || (saved && saved.roomCode) || "";
      this.formName = (saved && saved.name) || this._getDefaultPlayerName();
      this.formRole = (saved && saved.role === "audience") ? "audience" : "player";
      this.formTeam = this.formRole === "audience" ? "audience" : (saved && saved.team === "B" ? "B" : "A");

      this._render(true);

      // Auto-Reconnect تلقائي عند وجود جلسة محفوظة مطابقة (أو عند تحديث الصفحة داخل الغرفة)
      const shouldAutoReconnect =
        Boolean(saved && saved.roomCode && saved.playerId && saved.name) &&
        (!urlCode || urlCode === saved.roomCode);

      if (shouldAutoReconnect && !this.joined) {
        this._attemptAutoReconnect(saved);
      }
    }

    close() {
      const sync = window.TaaleelahTvRoomSync;
      this._stopTimerLoop();
      if (this._winFlashTimer) {
        clearTimeout(this._winFlashTimer);
        this._winFlashTimer = null;
      }
      if (this._reactionCooldownTimer) {
        clearTimeout(this._reactionCooldownTimer);
        this._reactionCooldownTimer = null;
      }
      if (sync) sync.disconnect();
      this.joined = false;
      this.isOpenFlag = false;
      if (this.root) {
        this.root.hidden = true;
        this.root.setAttribute("aria-hidden", "true");
        this.root.innerHTML = "";
      }
      document.body.classList.remove("is-tv-join-modal-open", "is-tv-join-mode");
      if (this.standaloneMode) {
        try {
          window.location.href = window.location.origin + "/";
        } catch (_e) {}
      }
    }

    _getDefaultPlayerName() {
      try {
        const cs = window.SeenJeemCloudSync && window.SeenJeemCloudSync.getState ? window.SeenJeemCloudSync.getState() : null;
        if (cs && cs.user && cs.user.displayName) {
          return String(cs.user.displayName).trim().split(" ")[0].slice(0, 20);
        }
      } catch (_e) {}
      return "";
    }

    async _attemptAutoReconnect(saved) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;
      this.autoReconnecting = true;
      this.busy = true;
      this.errorMsg = "";
      this.statusBanner = `🔄 جاري إعادة الاتصال تلقائياً بالغرفة ${saved.roomCode}...`;
      this._render(true);

      try {
        const check = await sync.checkRoomExists(saved.roomCode);
        if (!check.exists) {
          sync.clearPlayerSession();
          this.autoReconnecting = false;
          this.busy = false;
          this.statusBanner = "";
          this._render(true);
          return;
        }
        await this._executeJoin({
          roomCode: saved.roomCode,
          name: saved.name,
          team: saved.team,
          role: saved.role || "player",
          existingPlayerId: saved.playerId,
          isReconnect: true
        });
      } catch (_err) {
        this.autoReconnecting = false;
        this.busy = false;
        this.statusBanner = "";
        this._render(true);
      }
    }

    async _executeJoin({ roomCode, name, team, role = "player", existingPlayerId = null, isReconnect = false }) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;

      this.busy = true;
      this.errorMsg = "";
      this._render(true);

      try {
        const res = await sync.joinRoom({
          roomCode,
          name,
          team,
          role,
          existingPlayerId,
          onRoomUpdate: (data, info) => this._handleRoomUpdate(data, info),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            this._updateConnPillOnly();
          }
        });

        this.joined = true;
        this.busy = false;
        this.autoReconnecting = false;
        this.roomCode = res.roomCode;
        this.playerId = res.playerId;
        this.playerName = res.name;
        this.playerTeam = res.team;
        this.playerRole = res.role === "audience" ? "audience" : "player";
        this.transport = res.transport || "firebase";
        this._wasHost = Boolean(res.isHost);
        this.statusBanner = isReconnect
          ? `✅ تمت إعادة الاتصال بالغرفة ${res.roomCode} بنجاح!`
          : this.playerRole === "audience"
            ? `👀 انضممت للغرفة ${res.roomCode} كجمهور — استمتع بالتفاعل المباشر!`
            : res.isHost
              ? "👑 تم تعيينك كمُقدّم الغرفة تلقائياً!"
              : `✅ انضممت إلى الغرفة ${res.roomCode}!`;

        // تحديث الرابط إلى ?join=XXXX ليحافظ على Auto-Reconnect عند عمل Refresh
        try {
          if (this.standaloneMode && window.history && typeof window.history.replaceState === "function") {
            const url = new URL(window.location.href);
            url.searchParams.set("join", res.roomCode);
            url.searchParams.delete("mode");
            window.history.replaceState({}, "", url.toString());
          }
        } catch (_e) {}

        setTimeout(() => {
          if (this.statusBanner) {
            this.statusBanner = "";
            this._render(true);
          }
        }, 3200);

        this._render(true);
      } catch (err) {
        this.busy = false;
        this.autoReconnecting = false;
        this.errorMsg = (err && err.message) || "تعذّر الانضمام للغرفة، تحقق من الكود وحاول مجدداً.";
        this._render(true);
      }
    }

    _handleRoomUpdate(data, info) {
      if (!data || typeof data !== "object") {
        // الغرفة حُذفت أو انتهت
        this.room = null;
        this._render(true);
        return;
      }

      const prevHost = this._wasHost;
      this.room = data;
      if (info && info.transport) this.transport = info.transport;

      const meta = data.meta || {};
      const state = data.state || {};
      const buzzer = data.buzzer || {};
      const isHostNow = Boolean(meta.hostId && meta.hostId === this.playerId);

      if (state.teamNames) {
        if (state.teamNames.A) this.teamANameInput = state.teamNames.A;
        if (state.teamNames.B) this.teamBNameInput = state.teamNames.B;
      }

      if (isHostNow && !prevHost && this.joined) {
        this.statusBanner = "👑 أصبحت مُقدّم الغرفة الآن! الريموت جاهز تحت يدك.";
        try {
          navigator.vibrate?.(60);
        } catch (_e) {}
        setTimeout(() => {
          if (this.statusBanner.includes("أصبحت مُقدّم")) {
            this.statusBanner = "";
            this._render(true);
          }
        }, 3600);
      }
      this._wasHost = isHostNow;

      // وميض أخضر + اهتزاز على جوال الفائز بالجرس
      if (
        buzzer.locked &&
        buzzer.winnerId === this.playerId &&
        Number(buzzer.pressedAtServer) > this._lastWinBuzzTs
      ) {
        this._lastWinBuzzTs = Number(buzzer.pressedAtServer) || Date.now();
        this._triggerWinnerFeedback();
      }

      this._render(false);
      this._syncTimerLoop();

      if (meta.status === "ended") {
        this._ensureRecapPreview();
      } else {
        this._recapDataUrl = "";
        this._recapSig = "";
      }
    }

    async _ensureRecapPreview() {
      const gen = window.TaaleelahTvRecapCard;
      if (!gen || !this.room || !this.room.meta || this.room.meta.status !== "ended") return;
      const st = this.room.state || {};
      const sig = `${this.roomCode}|${(st.teamScores && st.teamScores.A) || 0}|${(st.teamScores && st.teamScores.B) || 0}|${Object.keys(this.room.players || {}).length}|${st.updatedAt || 0}`;
      if (sig === this._recapSig && this._recapDataUrl) return;
      this._recapSig = sig;
      try {
        const { canvas } = await gen.generateStoryCanvas(this.room, this.roomCode);
        this._recapDataUrl = canvas.toDataURL("image/png");
        const img = document.getElementById("tvj-recap-preview-img");
        if (img) {
          img.src = this._recapDataUrl;
          img.hidden = false;
        }
      } catch (_e) {}
    }

    async _handleSendReaction(content) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;
      const res = await sync.sendReaction(content);
      if (!res.ok) {
        if (res.reason === "rate_limited") {
          this.reactionToast = "⏳ انتظر لحظة قبل إرسال تفاعل جديد";
          this._render(true);
        } else if (res.reason === "rules_not_published") {
          this.reactionToast = "⚠️ يرجى نشر قواعد reactions المحدّثة في Firebase Console";
          this._render(true);
        }
        return;
      }
      this.reactionCooldownUntil = Date.now() + (res.cooldownMs || 1600);
      this.reactionToast = `✨ تم إرسال «${content}» إلى الشاشة!`;
      this._render(true);
      if (this._reactionCooldownTimer) clearTimeout(this._reactionCooldownTimer);
      this._reactionCooldownTimer = setTimeout(() => {
        this.reactionCooldownUntil = 0;
        this.reactionToast = "";
        this._reactionCooldownTimer = null;
        this._render(true);
      }, res.cooldownMs || 1600);
    }

    _renderReactionsBarHtml() {
      const sync = window.TaaleelahTvRoomSync;
      const list = (sync && sync.LIVE_REACTIONS) || [
        { id: "fire", content: "🔥" },
        { id: "laugh", content: "😂" },
        { id: "clap", content: "👏" },
        { id: "wow", content: "😮" },
        { id: "kafo", content: "كفو!" },
        { id: "yasater", content: "يا ساتر!" }
      ];
      const inCooldown = Date.now() < this.reactionCooldownUntil;
      return `
        <section class="tvj-card tvj-reactions-bar-card" aria-label="التفاعلات الحية على الشاشة">
          <div class="tvj-reactions-head">
            <span>🎉 تفاعل مباشر على الشاشة</span>
            ${
              this.reactionToast
                ? `<span class="tvj-rx-feedback">${escapeHtml(this.reactionToast)}</span>`
                : inCooldown
                  ? `<span class="tvj-rx-feedback">⏳ لحظة...</span>`
                  : `<span class="tvj-rx-hint">تظهر على التلفزيون فوراً</span>`
            }
          </div>
          <div class="tvj-reactions-grid">
            ${list
              .map(
                (r) => `
              <button
                type="button"
                class="tvj-rx-btn${r.type === "phrase" ? " is-phrase" : ""}"
                data-send-reaction="${escapeHtml(r.content)}"
                ${inCooldown ? "disabled" : ""}
                aria-label="إرسال تفاعل ${escapeHtml(r.label || r.content)}"
              >
                ${escapeHtml(r.content)}
              </button>
            `
              )
              .join("")}
          </div>
        </section>
      `;
    }

    _renderRecapSectionHtml({ isHost = false } = {}) {
      const gen = window.TaaleelahTvRecapCard;
      const summary = gen ? gen.computeRecapSummary(this.room, this.roomCode) : null;
      return `
        <section class="tvj-card tvj-recap-card">
          <div class="tvj-recap-hero">
            <span class="tvj-recap-trophy">🏆</span>
            <h2 class="tvj-recap-title">${summary ? (summary.isDraw ? "تعادل مثير!" : `بطل السهرة: ${escapeHtml(summary.winnerTeamName)}`) : "انتهت الجولة!"}</h2>
            <p class="tvj-recap-sub">بطاقة التتويج جاهزة بمقاس الستوري 9:16 لإنستغرام وتيك توك</p>
          </div>

          ${
            summary
              ? `
                <div class="tvj-awards-list">
                  ${summary.awards
                    .map(
                      (aw) => `
                    <div class="tvj-award-item" style="--aw-accent:${escapeHtml(aw.accent)}">
                      <span class="tvj-award-ico">${escapeHtml(aw.icon)}</span>
                      <div class="tvj-award-copy">
                        <span class="tvj-award-label">${escapeHtml(aw.title)}</span>
                        <strong>${escapeHtml(aw.winner)}</strong>
                        <small>${escapeHtml(aw.detail)}</small>
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              `
              : ""
          }

          <div class="tvj-recap-preview-wrap">
            <img
              id="tvj-recap-preview-img"
              class="tvj-recap-preview-img"
              alt="معاينة بطاقة التتويج 9:16"
              src="${this._recapDataUrl || ""}"
              ${this._recapDataUrl ? "" : "hidden"}
            />
          </div>

          <button type="button" id="tvj-btn-share-recap" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this.recapBusy ? "disabled" : ""}>
            ${this.recapBusy ? "⏳ جاري تجهيز البطاقة..." : "📸 تحميل / مشاركة الستوري"}
          </button>

          ${
            isHost
              ? `<button type="button" id="tvj-btn-back-lobby" class="tvj-btn tvj-btn-secondary">
                  🔄 العودة للوبي وبدء جولة جديدة
                </button>`
              : ""
          }
        </section>
      `;
    }

    _triggerWinnerFeedback() {
      this._winFlashActive = true;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(80);
        }
      } catch (_e) {}
      if (this._winFlashTimer) clearTimeout(this._winFlashTimer);
      this._winFlashTimer = setTimeout(() => {
        this._winFlashActive = false;
        this._winFlashTimer = null;
        this._render(true);
      }, 1400);
    }

    _updateConnPillOnly() {
      const el = document.getElementById("tvj-conn-pill");
      if (!el) return;
      el.className = `tvj-conn-pill ${this.connected ? "is-on" : "is-off"}`;
      el.textContent = this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال...";
    }

    _stopTimerLoop() {
      if (this._timerRaf) {
        cancelAnimationFrame(this._timerRaf);
        this._timerRaf = null;
      }
    }

    _computeRemainingSec(timer) {
      if (!timer || typeof timer !== "object") return 0;
      const sync = window.TaaleelahTvRoomSync;
      const nowServer = sync ? sync.getServerNow() : Date.now();
      if (timer.status === "running" && Number(timer.endsAtServer) > 0) {
        return Math.max(0, Math.ceil((Number(timer.endsAtServer) - nowServer) / 1000));
      }
      return Math.max(0, Number(timer.remainingSec ?? timer.durationSec) || 0);
    }

    _syncTimerLoop() {
      this._stopTimerLoop();
      const timer = this.room && this.room.state && this.room.state.timer;
      if (!timer || timer.status !== "running" || !Number(timer.endsAtServer)) return;
      const sync = window.TaaleelahTvRoomSync;

      const tick = () => {
        const el = document.getElementById("tvj-timer-clock");
        if (!el) {
          this._timerRaf = null;
          return;
        }
        const nowServer = sync ? sync.getServerNow() : Date.now();
        const remMs = Math.max(0, Number(timer.endsAtServer) - nowServer);
        const remSec = Math.ceil(remMs / 1000);
        el.textContent = formatClock(remSec);
        el.classList.toggle("is-urgent", remSec > 0 && remSec <= 8);
        if (remMs > 0) {
          this._timerRaf = requestAnimationFrame(tick);
        } else {
          this._timerRaf = null;
        }
      };
      this._timerRaf = requestAnimationFrame(tick);
    }

    _getPlayersList() {
      const map = (this.room && this.room.players) || {};
      const hostId = (this.room && this.room.meta && this.room.meta.hostId) || "";
      return Object.keys(map)
        .map((id) => ({
          id,
          ...map[id],
          isHost: id === hostId || Boolean(map[id] && map[id].isHost)
        }))
        .filter((p) => p && p.name)
        .sort((a, b) => {
          if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
          if ((a.online !== false) !== (b.online !== false)) return a.online !== false ? -1 : 1;
          return (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0);
        });
    }

    /* =========================================================
       1) شاشة الانضمام بالكود القصير
       ========================================================= */
    _renderJoinFormHtml() {
      return `
        <div class="tvj-shell">
          <header class="tvj-topbar">
            <div class="tvj-brand">
              <span class="tvj-brand-icon">📺</span>
              <div>
                <strong>تعليلة <span>TV</span></strong>
                <small>انضم لشاشة التلفزيون من جوالك</small>
              </div>
            </div>
            <button type="button" id="tvj-btn-close-join" class="tvj-btn tvj-btn-ghost tvj-btn-compact">
              ${this.standaloneMode ? "🏠 الرئيسية" : "✕ إغلاق"}
            </button>
          </header>

          <main class="tvj-card tvj-join-card">
            <div class="tvj-hero-badge">⚡ دخول سريع • ريموت المُقدّم + جرس السرعة</div>
            <h1 class="tvj-title">انضم لغرفة التلفزيون</h1>
            <p class="tvj-subtitle">
              أدخل كود الغرفة القصير الظاهر على شاشة التلفزيون (4 خانات)، ثم اكتب اسمك واختر فريقك.
            </p>

            ${
              this.statusBanner
                ? `<div class="tvj-alert is-info" role="status">${escapeHtml(this.statusBanner)}</div>`
                : ""
            }
            ${
              this.errorMsg
                ? `<div class="tvj-alert is-error" role="alert">⚠️ ${escapeHtml(this.errorMsg)}</div>`
                : ""
            }

            <form id="tvj-join-form" class="tvj-form" novalidate>
              <div class="tvj-field">
                <label for="tvj-code-input">🔑 كود الغرفة (4 خانات)</label>
                <input
                  type="text"
                  id="tvj-code-input"
                  class="tvj-input tvj-code-input"
                  maxlength="4"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  placeholder="ABCD"
                  value="${escapeHtml(this.formCode)}"
                  ${this.busy ? "disabled" : ""}
                  required
                />
              </div>

              <div class="tvj-field">
                <label for="tvj-name-input">👤 اسمك في الغرفة</label>
                <input
                  type="text"
                  id="tvj-name-input"
                  class="tvj-input"
                  maxlength="24"
                  autocomplete="nickname"
                  placeholder="مثال: أحمد"
                  value="${escapeHtml(this.formName)}"
                  ${this.busy ? "disabled" : ""}
                  required
                />
              </div>

              <div class="tvj-field">
                <span class="tvj-field-label">🏆 اختر فريقك أو وضع الجمهور</span>
                <div class="tvj-team-picker" role="radiogroup" aria-label="اختيار الفريق أو الجمهور">
                  <button
                    type="button"
                    class="tvj-team-opt is-team-a${this.formRole === "player" && this.formTeam === "A" ? " is-selected" : ""}"
                    data-pick-team="A"
                    ${this.busy ? "disabled" : ""}
                  >
                    <span>🔵</span>
                    <strong>الفريق الأول</strong>
                  </button>
                  <button
                    type="button"
                    class="tvj-team-opt is-team-b${this.formRole === "player" && this.formTeam === "B" ? " is-selected" : ""}"
                    data-pick-team="B"
                    ${this.busy ? "disabled" : ""}
                  >
                    <span>🟠</span>
                    <strong>الفريق الثاني</strong>
                  </button>
                  <button
                    type="button"
                    id="tvj-pick-audience"
                    class="tvj-team-opt is-audience${this.formRole === "audience" ? " is-selected" : ""}"
                    data-pick-role="audience"
                    ${this.busy ? "disabled" : ""}
                  >
                    <span>👀</span>
                    <strong>انضم كـ جمهور (تفاعل فقط)</strong>
                  </button>
                </div>
              </div>

              <button type="submit" id="tvj-submit-join" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this.busy ? "disabled" : ""}>
                ${this.busy ? "⏳ جاري الاتصال بالغرفة..." : "🚀 انضمام للغرفة الآن"}
              </button>
            </form>

            <div class="tvj-footnote">
              👑 أول لاعب ينضم للغرفة يحصل تلقائياً على <strong>ريموت المُقدّم الذكي</strong>، ويمكنه نقله لأي لاعب لاحقاً.
            </div>
          </main>
        </div>
      `;
    }

    /* =========================================================
       2) ريموت المُقدّم الذكي (Host Controller)
       ========================================================= */
    _renderHostControllerHtml() {
      const sync = window.TaaleelahTvRoomSync;
      const meta = (this.room && this.room.meta) || {};
      const st = (this.room && this.room.state) || {};
      const buzzer = (this.room && this.room.buzzer) || {};
      const players = this._getPlayersList();
      const onlineCount = players.filter((p) => p.online !== false).length;
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const isPlaying = meta.status === "playing";
      const isMuted = Boolean(meta.tvMuted);
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const remSec = this._computeRemainingSec(timer);
      const isTimerRunning = timer.status === "running";
      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      const blockedCount = buzzer.blockedPlayerIds ? Object.keys(buzzer.blockedPlayerIds).length : 0;
      const cats = sync ? sync.getAvailableCategories() : [];
      const games = (sync && sync.TV_ROOM_GAMES) || [];
      const reactionMs =
        hasWinner && Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;

      return `
        <div class="tvj-shell tvj-remote-shell">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">📺 <strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-host">👑 المُقدّم</span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال..."}
              </span>
            </div>
            <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
              خروج
            </button>
          </header>

          ${
            this.transport === "local"
              ? `<div class="tvj-alert is-warn">🧪 وضع اختبار محلي نشط (بانتظار نشر قواعد tvRooms في Firebase Console)</div>`
              : ""
          }
          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${escapeHtml(this.statusBanner)}</div>`
              : ""
          }
          ${
            this.errorMsg
              ? `<div class="tvj-alert is-error" role="alert">⚠️ ${escapeHtml(this.errorMsg)}</div>`
              : ""
          }

          <nav class="tvj-subtabs" role="tablist" aria-label="أقسام الريموت">
            <button
              type="button"
              role="tab"
              aria-selected="${this.hostSubTab === "remote" ? "true" : "false"}"
              class="tvj-subtab-btn${this.hostSubTab === "remote" ? " is-active" : ""}"
              data-host-tab="remote"
            >
              🎮 الريموت والتحكم
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="${this.hostSubTab === "players" ? "true" : "false"}"
              class="tvj-subtab-btn${this.hostSubTab === "players" ? " is-active" : ""}"
              data-host-tab="players"
            >
              👥 الغرفة (${onlineCount})
            </button>
          </nav>

          ${
            this.hostSubTab === "players"
              ? this._renderPlayersRosterPanelHtml(players, buzzer, true)
              : `
                <!-- شريط النقاط والصوت السريع -->
                <section class="tvj-card tvj-scoreboard-strip">
                  <div class="tvj-score-box is-team-a">
                    <span class="tvj-score-name">🔵 ${escapeHtml(teamNames.A || "الفريق الأول")}</span>
                    <strong class="tvj-score-num">${Number(teamScores.A) || 0}</strong>
                    <div class="tvj-score-steppers">
                      <button type="button" class="tvj-mini-step" data-score-team="A" data-score-delta="100" aria-label="زيادة نقاط الفريق الأول">+100</button>
                      <button type="button" class="tvj-mini-step" data-score-team="A" data-score-delta="-100" aria-label="إنقاص نقاط الفريق الأول">-100</button>
                    </div>
                  </div>
                  <div class="tvj-score-box is-team-b">
                    <span class="tvj-score-name">🟠 ${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
                    <strong class="tvj-score-num">${Number(teamScores.B) || 0}</strong>
                    <div class="tvj-score-steppers">
                      <button type="button" class="tvj-mini-step" data-score-team="B" data-score-delta="100" aria-label="زيادة نقاط الفريق الثاني">+100</button>
                      <button type="button" class="tvj-mini-step" data-score-team="B" data-score-delta="-100" aria-label="إنقاص نقاط الفريق الثاني">-100</button>
                    </div>
                  </div>
                </section>

                ${
                  !isPlaying
                    ? `
                      <!-- لوحة اختيار اللعبة والفئة وبدء الجولة -->
                      <section class="tvj-card tvj-launcher-card">
                        <h2 class="tvj-section-title">🎯 اختر اللعبة وابدأ الجولة</h2>
                        <div class="tvj-game-grid">
                          ${games
                            .map(
                              (g) => `
                            <button
                              type="button"
                              class="tvj-game-pill${this.selectedGameId === g.id ? " is-selected" : ""}"
                              data-select-game="${escapeHtml(g.id)}"
                            >
                              <span class="tvj-game-ico">${escapeHtml(g.icon)}</span>
                              <div class="tvj-game-copy">
                                <strong>${escapeHtml(g.name)}</strong>
                                <small>${escapeHtml(g.desc)}</small>
                              </div>
                            </button>
                          `
                            )
                            .join("")}
                        </div>

                        <div class="tvj-field">
                          <label for="tvj-cat-select">📚 الفئة</label>
                          <select id="tvj-cat-select" class="tvj-input tvj-select">
                            <option value="all"${this.selectedCategoryId === "all" ? " selected" : ""}>✨ عشوائي من كل الفئات</option>
                            ${cats
                              .map(
                                (c) =>
                                  `<option value="${escapeHtml(c.id)}"${this.selectedCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.icon)} ${escapeHtml(c.name)} (${c.questions.length})</option>`
                              )
                              .join("")}
                          </select>
                        </div>

                        <div class="tvj-field">
                          <span class="tvj-field-label">⏱️ مدة المؤقت</span>
                          <div class="tvj-dur-pills">
                            ${[15, 30, 45, 60]
                              .map(
                                (sec) =>
                                  `<button type="button" class="tvj-dur-btn${this.selectedDurationSec === sec ? " is-active" : ""}" data-pick-dur="${sec}">${sec} ث</button>`
                              )
                              .join("")}
                          </div>
                        </div>

                        <div class="tvj-two-col-inputs">
                          <div class="tvj-field">
                            <label for="tvj-team-a-name">🔵 اسم الفريق الأول</label>
                            <input type="text" id="tvj-team-a-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamANameInput)}" />
                          </div>
                          <div class="tvj-field">
                            <label for="tvj-team-b-name">🟠 اسم الفريق الثاني</label>
                            <input type="text" id="tvj-team-b-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamBNameInput)}" />
                          </div>
                        </div>

                        <button type="button" id="tvj-btn-start-round" class="tvj-btn tvj-btn-primary tvj-btn-lg">
                          ▶️ بدء الجولة على التلفزيون
                        </button>

                        <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                          ${isMuted ? "🔇 صوت التلفزيون مكتوم (اضغط للتشغيل)" : "🔊 كتم صوت شاشة التلفزيون"}
                        </button>
                      </section>
                    `
                    : `
                      <!-- بطاقة تقييم صاحب الجرس (تظهر فوراً عند فوز أحد اللاعبين بالجرس) -->
                      ${
                        hasWinner
                          ? `
                            <section class="tvj-card tvj-buzzer-judge-card is-team-${buzzer.winnerTeam === "B" ? "b" : "a"}" role="alert">
                              <div class="tvj-judge-header">
                                <span class="tvj-judge-bell">🔔</span>
                                <div>
                                  <div class="tvj-judge-eyebrow">صاحب أسرع جرس!</div>
                                  <strong class="tvj-judge-winner">${escapeHtml(buzzer.winnerName || "لاعب")}</strong>
                                  <span class="tvj-judge-team">
                                    ${buzzer.winnerTeam === "B" ? `🟠 ${escapeHtml(teamNames.B)}` : `🔵 ${escapeHtml(teamNames.A)}`}
                                    ${reactionMs ? ` • ⏱️ ${reactionMs}ms` : ""}
                                  </span>
                                </div>
                              </div>
                              <div class="tvj-judge-actions">
                                <button type="button" id="tvj-btn-judge-correct" class="tvj-btn tvj-btn-success tvj-btn-lg">
                                  ✅ إجابة صحيحة (+${Number(st.questionPoints) || 200})
                                </button>
                                <button type="button" id="tvj-btn-judge-wrong" class="tvj-btn tvj-btn-danger tvj-btn-lg">
                                  ❌ إجابة خاطئة (إعادة فتح الجرس)
                                </button>
                              </div>
                            </section>
                          `
                          : ""
                      }

                      <!-- معاينة السؤال والإجابة السرية للمُقدّم -->
                      <section class="tvj-card tvj-host-q-card">
                        <div class="tvj-q-meta-row">
                          <span class="tvj-pill">${escapeHtml(st.categoryIcon || "🎯")} ${escapeHtml(st.categoryName || "")}</span>
                          <span class="tvj-pill is-gold">السؤال ${(Number(st.questionIndex) || 0) + 1} • ${Number(st.questionPoints) || 200} نقطة</span>
                        </div>
                        <p class="tvj-q-text">${escapeHtml(st.questionText || "")}</p>
                        <div class="tvj-host-secret-box">
                          <div class="tvj-secret-row">
                            <span class="tvj-secret-label">🔒 الإجابة (للمُقدّم فقط):</span>
                            <strong class="tvj-secret-answer">${escapeHtml(st.answerText || "—")}</strong>
                          </div>
                          ${
                            st.hintText
                              ? `<div class="tvj-secret-row is-hint">
                                  <span class="tvj-secret-label">💡 التلميح:</span>
                                  <span>${escapeHtml(st.hintText)}</span>
                                </div>`
                              : ""
                          }
                        </div>
                      </section>

                      <!-- أزرار التحكم بالسؤال -->
                      <section class="tvj-card tvj-controls-card">
                        <h3 class="tvj-section-subtitle">🎯 التحكم بالسؤال</h3>
                        <div class="tvj-ctrl-grid-2">
                          <button type="button" id="tvj-btn-toggle-hint" class="tvj-btn ${st.showHint ? "tvj-btn-amber" : "tvj-btn-secondary"}">
                            ${st.showHint ? "🙈 إخفاء التلميح" : "💡 إظهار التلميح"}
                          </button>
                          <button type="button" id="tvj-btn-toggle-answer" class="tvj-btn ${st.showAnswer ? "tvj-btn-success" : "tvj-btn-secondary"}">
                            ${st.showAnswer ? "🙈 إخفاء الإجابة" : "✅ إظهار الإجابة"}
                          </button>
                          <button type="button" id="tvj-btn-next-q" class="tvj-btn tvj-btn-primary">
                            ⏭️ السؤال التالي
                          </button>
                          <button type="button" id="tvj-btn-skip-q" class="tvj-btn tvj-btn-secondary">
                            ⏩ تخطي السؤال
                          </button>
                        </div>
                      </section>

                      <!-- التحكم بالجرس وصوت التلفزيون -->
                      <section class="tvj-card tvj-controls-card">
                        <div class="tvj-section-head-inline">
                          <h3 class="tvj-section-subtitle">🔔 الجرس والصوت</h3>
                          ${
                            blockedCount > 0
                              ? `<span class="tvj-pill is-danger-soft">🚫 مستبعدون بهذا السؤال: ${blockedCount}</span>`
                              : ""
                          }
                        </div>
                        <div class="tvj-ctrl-grid-2">
                          <button
                            type="button"
                            id="tvj-btn-toggle-buzzer"
                            class="tvj-btn ${buzzer.open && !buzzer.locked ? "tvj-btn-danger" : "tvj-btn-success"}"
                          >
                            ${buzzer.open && !buzzer.locked ? "🔒 إغلاق الجرس" : "🔔 فتح الجرس للاعبين"}
                          </button>
                          <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                            ${isMuted ? "🔇 التلفزيون مكتوم" : "🔊 كتم التلفزيون"}
                          </button>
                        </div>
                      </section>

                      <!-- التحكم بالمؤقت المتزامن -->
                      <section class="tvj-card tvj-controls-card">
                        <div class="tvj-timer-head">
                          <h3 class="tvj-section-subtitle">⏱️ المؤقت المتزامن</h3>
                          <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= 8 ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
                        </div>
                        <div class="tvj-ctrl-grid-3">
                          <button type="button" id="tvj-btn-timer-toggle" class="tvj-btn ${isTimerRunning ? "tvj-btn-amber" : "tvj-btn-primary"}">
                            ${isTimerRunning ? "⏸️ إيقاف مؤقت" : "▶️ تشغيل"}
                          </button>
                          <button type="button" id="tvj-btn-timer-reset" class="tvj-btn tvj-btn-secondary">
                            🔄 إعادة التوقيت
                          </button>
                          <button type="button" id="tvj-btn-end-round" class="tvj-btn tvj-btn-danger-ghost">
                            🏆 إنهاء وإعلان النتائج
                          </button>
                        </div>
                      </section>
                    `
                }

                ${
                  meta.status === "ended"
                    ? this._renderRecapSectionHtml({ isHost: true })
                    : ""
                }

                ${this._renderReactionsBarHtml()}
              `
          }
        </div>
      `;
    }

    _renderPlayersRosterPanelHtml(players, buzzer, canTransfer) {
      const blocked = (buzzer && buzzer.blockedPlayerIds) || {};
      const teamNames = (this.room && this.room.state && this.room.state.teamNames) || {
        A: "الفريق الأول",
        B: "الفريق الثاني"
      };
      return `
        <section class="tvj-card tvj-roster-card">
          <h2 class="tvj-section-title">👥 اللاعبون في الغرفة (${players.length})</h2>
          ${
            players.length === 0
              ? `<p class="tvj-empty-note">لا يوجد لاعبون بعد...</p>`
              : `<div class="tvj-roster-list">
                  ${players
                    .map((p) => {
                      const isOnline = p.online !== false;
                      const isSelf = p.id === this.playerId;
                      const isAud = p.role === "audience";
                      const isBlocked = Boolean(blocked[p.id]);
                      const tLabel = isAud
                        ? "👀 جمهور (تفاعل فقط)"
                        : p.team === "B"
                          ? `🟠 ${teamNames.B}`
                          : `🔵 ${teamNames.A}`;
                      return `
                        <div class="tvj-player-row${p.isHost ? " is-host-row" : ""}${isAud ? " is-audience-row" : ""}${!isOnline ? " is-offline" : ""}">
                          <div class="tvj-player-info">
                            <span class="tvj-online-dot ${isOnline ? "is-on" : "is-off"}" aria-label="${isOnline ? "متصل" : "غير متصل"}"></span>
                            <div class="tvj-player-text">
                              <strong>${escapeHtml(p.name)}${isSelf ? " (أنت)" : ""}</strong>
                              <span class="tvj-player-meta">
                                ${escapeHtml(tLabel)}
                                ${p.isHost ? " • 👑 المُقدّم" : ""}
                                ${isBlocked ? " • 🚫 محظور بهذا السؤال" : ""}
                                ${!isOnline ? " • ⚪ غير متصل" : ""}
                              </span>
                            </div>
                          </div>
                          ${
                            canTransfer && !p.isHost && !isAud && isOnline
                              ? `<button type="button" class="tvj-btn tvj-btn-gold tvj-btn-compact" data-transfer-host="${escapeHtml(p.id)}">
                                  👑 نقل التقديم
                                </button>`
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
          }
        </section>
      `;
    }

    /* =========================================================
       3) واجهة جرس السرعة للاعب (Player Buzzer View)
       ========================================================= */
    _renderPlayerBuzzerHtml() {
      const meta = (this.room && this.room.meta) || {};
      const st = (this.room && this.room.state) || {};
      const buzzer = (this.room && this.room.buzzer) || {};
      const players = this._getPlayersList();
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const isPlaying = meta.status === "playing";
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const remSec = this._computeRemainingSec(timer);

      const isBlocked = Boolean(buzzer.blockedPlayerIds && buzzer.blockedPlayerIds[this.playerId]);
      const isWinner = Boolean(buzzer.locked && buzzer.winnerId === this.playerId);
      const someoneElseWon = Boolean(buzzer.locked && buzzer.winnerId && buzzer.winnerId !== this.playerId);
      const canBuzz = Boolean(isPlaying && buzzer.open && !buzzer.locked && !isBlocked && !this.buzzBusy);

      let buzzerStateClass = "is-closed";
      let buzzerIcon = "🔒";
      let buzzerMainText = "الجرس مغلق حالياً";
      let buzzerSubText = isPlaying ? "انتظر فتح الجرس من المُقدّم" : "بانتظار بدء الجولة من المُقدّم...";

      if (isWinner) {
        buzzerStateClass = `is-won${this._winFlashActive ? " is-flash" : ""}`;
        buzzerIcon = "🎉";
        buzzerMainText = "أنت الأسرع!";
        buzzerSubText = "أجب الآن بصوت واضح على السؤال!";
      } else if (someoneElseWon) {
        buzzerStateClass = "is-lost";
        buzzerIcon = "⚡";
        buzzerMainText = `سبقك ${buzzer.winnerName || "لاعب آخر"}!`;
        buzzerSubText = "تم قفل الجرس — استعد للسؤال التالي أو إعادة الفتح";
      } else if (isBlocked) {
        buzzerStateClass = "is-blocked";
        buzzerIcon = "🚫";
        buzzerMainText = "تم استبعادك من هذا السؤال";
        buzzerSubText = "انتظر السؤال التالي للعودة إلى المنافسة";
      } else if (canBuzz) {
        buzzerStateClass = "is-open";
        buzzerIcon = "🔔";
        buzzerMainText = "اضغط الجرس الآن!";
        buzzerSubText = "أول ضغطة تسجل فورياً بتوقيت السيرفر";
      }

      return `
        <div class="tvj-shell tvj-player-shell${this._winFlashActive ? " is-win-screen-flash" : ""}">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">📺 <strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-team-${this.playerTeam === "B" ? "b" : "a"}">
                ${this.playerTeam === "B" ? "🟠" : "🔵"} ${escapeHtml(this.playerName)}
              </span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال..."}
              </span>
            </div>
            <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
              خروج
            </button>
          </header>

          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${escapeHtml(this.statusBanner)}</div>`
              : ""
          }

          <!-- شريط النقاط والمؤقت -->
          <section class="tvj-card tvj-player-scores">
            <div class="tvj-pscore is-team-a">
              <span>🔵 ${escapeHtml(teamNames.A || "الفريق الأول")}</span>
              <strong>${Number(teamScores.A) || 0}</strong>
            </div>
            <div class="tvj-pscore-clock">
              <span>⏱️</span>
              <strong id="tvj-timer-clock" class="${remSec > 0 && remSec <= 8 ? "is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <div class="tvj-pscore is-team-b">
              <span>🟠 ${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
              <strong>${Number(teamScores.B) || 0}</strong>
            </div>
          </section>

          ${
            isPlaying && st.questionText
              ? `
                <section class="tvj-card tvj-player-q-card">
                  <div class="tvj-q-meta-row">
                    <span class="tvj-pill">${escapeHtml(st.categoryIcon || "🎯")} ${escapeHtml(st.categoryName || "")}</span>
                    <span class="tvj-pill is-gold">${Number(st.questionPoints) || 200} نقطة</span>
                  </div>
                  <p class="tvj-q-text">${escapeHtml(st.questionText)}</p>
                  ${
                    st.showHint && st.hintText
                      ? `<div class="tvj-reveal-chip is-hint">💡 تلميح: ${escapeHtml(st.hintText)}</div>`
                      : ""
                  }
                  ${
                    st.showAnswer && st.answerText
                      ? `<div class="tvj-reveal-chip is-answer">✅ الإجابة: ${escapeHtml(st.answerText)}</div>`
                      : ""
                  }
                </section>
              `
              : `
                <section class="tvj-card tvj-wait-card">
                  <div class="tvj-wait-ico">${meta.status === "ended" ? "🏆" : "📺"}</div>
                  <h2>${meta.status === "ended" ? "انتهت الجولة!" : "أنت متصل بشاشة التلفزيون"}</h2>
                  <p>${meta.status === "ended" ? "بانتظار بدء جولة جديدة من المُقدّم..." : "بانتظار المُقدّم لاختيار اللعبة وبدء الجولة..."}</p>
                </section>
              `
          }

          ${
            meta.status === "ended"
              ? this._renderRecapSectionHtml({ isHost: false })
              : `
                <!-- زر الجرس الضخم المتزامن عبر السيرفر -->
                <section class="tvj-buzzer-stage">
                  <button
                    type="button"
                    id="tvj-buzzer-btn"
                    class="tvj-huge-buzzer ${buzzerStateClass}"
                    ${canBuzz ? "" : "disabled"}
                    aria-live="assertive"
                  >
                    <span class="tvj-buzzer-ico">${buzzerIcon}</span>
                    <strong class="tvj-buzzer-main">${escapeHtml(buzzerMainText)}</strong>
                    <span class="tvj-buzzer-sub">${escapeHtml(buzzerSubText)}</span>
                  </button>
                </section>
              `
          }

          ${this._renderReactionsBarHtml()}

          ${this._renderPlayersRosterPanelHtml(players, buzzer, false)}
        </div>
      `;
    }

    /* =========================================================
       4) واجهة وضع الجمهور (Audience Mode — تفاعل فقط بدون جرس)
       ========================================================= */
    _renderAudienceViewHtml() {
      const meta = (this.room && this.room.meta) || {};
      const st = (this.room && this.room.state) || {};
      const buzzer = (this.room && this.room.buzzer) || {};
      const players = this._getPlayersList();
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const isPlaying = meta.status === "playing";
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const remSec = this._computeRemainingSec(timer);
      const audienceCount = players.filter((p) => p.role === "audience" && p.online !== false).length;

      return `
        <div class="tvj-shell tvj-audience-shell">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">📺 <strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-audience">👀 جمهور • ${escapeHtml(this.playerName)}</span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال..."}
              </span>
            </div>
            <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
              خروج
            </button>
          </header>

          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${escapeHtml(this.statusBanner)}</div>`
              : ""
          }

          <!-- شريط النقاط والمؤقت -->
          <section class="tvj-card tvj-player-scores">
            <div class="tvj-pscore is-team-a">
              <span>🔵 ${escapeHtml(teamNames.A || "الفريق الأول")}</span>
              <strong>${Number(teamScores.A) || 0}</strong>
            </div>
            <div class="tvj-pscore-clock">
              <span>⏱️</span>
              <strong id="tvj-timer-clock" class="${remSec > 0 && remSec <= 8 ? "is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <div class="tvj-pscore is-team-b">
              <span>🟠 ${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
              <strong>${Number(teamScores.B) || 0}</strong>
            </div>
          </section>

          <div class="tvj-audience-badge-bar">
            <span>👥 أنت تشاهد في وضع الجمهور (${audienceCount} مشاهد) — تفاعل وشجّع الفرق!</span>
          </div>

          ${
            meta.status === "ended"
              ? this._renderRecapSectionHtml({ isHost: false })
              : isPlaying && st.questionText
                ? `
                  <section class="tvj-card tvj-player-q-card">
                    <div class="tvj-q-meta-row">
                      <span class="tvj-pill">${escapeHtml(st.categoryIcon || "🎯")} ${escapeHtml(st.categoryName || "")}</span>
                      <span class="tvj-pill is-gold">${Number(st.questionPoints) || 200} نقطة</span>
                    </div>
                    <p class="tvj-q-text">${escapeHtml(st.questionText)}</p>
                    ${
                      buzzer.locked && buzzer.winnerName
                        ? `<div class="tvj-reveal-chip is-buzz-info">🔔 صاحب الجرس الآن: <strong>${escapeHtml(buzzer.winnerName)}</strong></div>`
                        : ""
                    }
                    ${
                      st.showHint && st.hintText
                        ? `<div class="tvj-reveal-chip is-hint">💡 تلميح: ${escapeHtml(st.hintText)}</div>`
                        : ""
                    }
                    ${
                      st.showAnswer && st.answerText
                        ? `<div class="tvj-reveal-chip is-answer">✅ الإجابة: ${escapeHtml(st.answerText)}</div>`
                        : ""
                    }
                  </section>
                `
                : `
                  <section class="tvj-card tvj-wait-card">
                    <div class="tvj-wait-ico">👀</div>
                    <h2>وضع الجمهور المباشر</h2>
                    <p>تابع السهرة مع الشلة وأرسل تفاعلاتك الحية لتظهر على شاشة التلفزيون!</p>
                  </section>
                `
          }

          ${this._renderReactionsBarHtml()}

          ${this._renderPlayersRosterPanelHtml(players, buzzer, false)}
        </div>
      `;
    }

    _render(force = false) {
      if (!this.root || !this.isOpenFlag) return;

      let html = "";
      if (!this.joined) {
        html = this._renderJoinFormHtml();
      } else if (this.playerRole === "audience") {
        html = this._renderAudienceViewHtml();
      } else {
        const hostId = this.room && this.room.meta ? this.room.meta.hostId : "";
        const isHost = Boolean(hostId && hostId === this.playerId);
        html = isHost ? this._renderHostControllerHtml() : this._renderPlayerBuzzerHtml();
      }

      if (!force && html === this._lastRenderKey) return;
      this._lastRenderKey = html;
      this.root.innerHTML = html;
      this._bindEvents();
    }

    _bindEvents() {
      const sync = window.TaaleelahTvRoomSync;
      if (!this.root || !sync) return;

      // 1) شاشة الانضمام
      const closeJoinBtn = document.getElementById("tvj-btn-close-join");
      if (closeJoinBtn) {
        closeJoinBtn.addEventListener("click", () => this.close());
      }

      const codeInp = document.getElementById("tvj-code-input");
      if (codeInp) {
        codeInp.addEventListener("input", () => {
          const norm = sync.normalizeRoomCode(codeInp.value);
          if (codeInp.value !== norm) codeInp.value = norm;
          this.formCode = norm;
        });
      }

      const nameInp = document.getElementById("tvj-name-input");
      if (nameInp) {
        nameInp.addEventListener("input", () => {
          this.formName = nameInp.value;
        });
      }

      this.root.querySelectorAll("[data-pick-team]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.formRole = "player";
          this.formTeam = btn.dataset.pickTeam === "B" ? "B" : "A";
          this._render(true);
        });
      });

      this.root.querySelectorAll("[data-pick-role]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.formRole = btn.dataset.pickRole === "audience" ? "audience" : "player";
          if (this.formRole === "audience") this.formTeam = "audience";
          this._render(true);
        });
      });

      const joinForm = document.getElementById("tvj-join-form");
      if (joinForm) {
        joinForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const code = sync.normalizeRoomCode((codeInp && codeInp.value) || this.formCode);
          const name = String((nameInp && nameInp.value) || this.formName || "").trim();
          this.formCode = code;
          this.formName = name;
          this._executeJoin({ roomCode: code, name, team: this.formTeam, role: this.formRole });
        });
      }

      // 2) الخروج من الغرفة
      const leaveBtn = document.getElementById("tvj-btn-leave");
      if (leaveBtn) {
        leaveBtn.addEventListener("click", async () => {
          await sync.leaveRoom();
          this.joined = false;
          this.room = null;
          this.statusBanner = "تمت مغادرة الغرفة.";
          this._render(true);
        });
      }

      // 3) تبويبات ريموت المُقدّم
      this.root.querySelectorAll("[data-host-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.hostSubTab = btn.dataset.hostTab === "players" ? "players" : "remote";
          this._render(true);
        });
      });

      // 4) اختيارات بدء الجولة
      this.root.querySelectorAll("[data-select-game]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.selectedGameId = btn.dataset.selectGame || "trivia";
          const g = sync.TV_ROOM_GAMES.find((x) => x.id === this.selectedGameId);
          if (g && g.defaultTimerSec) this.selectedDurationSec = g.defaultTimerSec;
          this._render(true);
        });
      });

      const catSel = document.getElementById("tvj-cat-select");
      if (catSel) {
        catSel.addEventListener("change", () => {
          this.selectedCategoryId = catSel.value || "all";
        });
      }

      this.root.querySelectorAll("[data-pick-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.selectedDurationSec = Number(btn.dataset.pickDur) || 30;
          this._render(true);
        });
      });

      const teamAInp = document.getElementById("tvj-team-a-name");
      if (teamAInp) {
        teamAInp.addEventListener("input", () => {
          this.teamANameInput = teamAInp.value;
        });
      }
      const teamBInp = document.getElementById("tvj-team-b-name");
      if (teamBInp) {
        teamBInp.addEventListener("input", () => {
          this.teamBNameInput = teamBInp.value;
        });
      }

      const startRoundBtn = document.getElementById("tvj-btn-start-round");
      if (startRoundBtn) {
        startRoundBtn.addEventListener("click", () => {
          sync.startGame({
            gameId: this.selectedGameId,
            categoryId: this.selectedCategoryId,
            durationSec: this.selectedDurationSec,
            teamNames: {
              A: this.teamANameInput,
              B: this.teamBNameInput
            }
          });
        });
      }

      // 5) أزرار التحكم أثناء اللعب
      const bindClick = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("click", fn);
      };

      bindClick("tvj-btn-toggle-hint", () => sync.toggleHint());
      bindClick("tvj-btn-toggle-answer", () => sync.toggleAnswer());
      bindClick("tvj-btn-next-q", () => sync.goToNextQuestion({ isSkip: false }));
      bindClick("tvj-btn-skip-q", () => sync.goToNextQuestion({ isSkip: true }));
      bindClick("tvj-btn-mute-tv", () => sync.toggleTvMute());
      bindClick("tvj-btn-end-round", () => sync.endRound({ backToLobby: false }));
      bindClick("tvj-btn-back-lobby", () => sync.endRound({ backToLobby: true }));

      bindClick("tvj-btn-toggle-buzzer", () => {
        const bz = (this.room && this.room.buzzer) || {};
        const isCurrentlyOpen = Boolean(bz.open && !bz.locked);
        sync.setBuzzerOpen(!isCurrentlyOpen);
      });

      bindClick("tvj-btn-judge-correct", () => sync.judgeBuzzerCorrect());
      bindClick("tvj-btn-judge-wrong", () => sync.judgeBuzzerWrongReopen());

      bindClick("tvj-btn-timer-toggle", () => {
        const t = (this.room && this.room.state && this.room.state.timer) || {};
        sync.controlTimer(t.status === "running" ? "pause" : "start");
      });
      bindClick("tvj-btn-timer-reset", () => sync.controlTimer("reset"));

      this.root.querySelectorAll("[data-score-team]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sync.adjustTeamScore(btn.dataset.scoreTeam, Number(btn.dataset.scoreDelta) || 0);
        });
      });

      // 6) نقل دور المُقدّم
      this.root.querySelectorAll("[data-transfer-host]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const targetId = btn.dataset.transferHost;
          if (!targetId) return;
          await sync.transferHost(targetId);
          this.hostSubTab = "remote";
        });
      });

      // 7) أزرار التفاعلات الحية وزر تحميل/مشاركة بطاقة التتويج 9:16
      this.root.querySelectorAll("[data-send-reaction]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const content = btn.dataset.sendReaction;
          if (content) this._handleSendReaction(content);
        });
      });

      const shareRecapBtn = document.getElementById("tvj-btn-share-recap");
      if (shareRecapBtn) {
        shareRecapBtn.addEventListener("click", async () => {
          const gen = window.TaaleelahTvRecapCard;
          if (!gen || this.recapBusy) return;
          this.recapBusy = true;
          this._render(true);
          try {
            const res = await gen.shareOrDownloadRecap(this.room, this.roomCode);
            if (res && res.ok) {
              this.statusBanner =
                res.mode === "share"
                  ? "📸 تمت مشاركة بطاقة الستوري بنجاح!"
                  : `⬇️ تم تنزيل بطاقة الستوري (${res.filename})!`;
            }
          } finally {
            this.recapBusy = false;
            this._render(true);
          }
        });
      }

      // 8) زر الجرس الضخم للاعب
      const buzzerBtn = document.getElementById("tvj-buzzer-btn");
      if (buzzerBtn) {
        buzzerBtn.addEventListener("click", async () => {
          if (this.buzzBusy) return;
          this.buzzBusy = true;
          buzzerBtn.disabled = true;
          try {
            const st = (this.room && this.room.state) || {};
            const res = await sync.pressBuzzer({
              playerId: this.playerId,
              playerName: this.playerName,
              playerTeam: this.playerTeam,
              roundId: st.roundId || null
            });
            if (res && res.won) {
              this._lastWinBuzzTs = (res.buzzer && Number(res.buzzer.pressedAtServer)) || Date.now();
              this._triggerWinnerFeedback();
            }
          } finally {
            this.buzzBusy = false;
            this._render(true);
          }
        });
      }
    }
  }

  window.TaaleelahTvJoinView = new TaaleelahTvJoinView();
})();
