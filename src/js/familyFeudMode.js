/**
 * محرك وواجهة طور «تحدي الجمهور» (Family Feud / مين الأطليسي)
 * - يدعم غرف Firebase Realtime Database (/feudRooms/{roomCode}) مع رمز 4 أحرف + QR + جرس مواجهة عبر runTransaction
 * - يدعم الانضمام مباشرة كلاعب من شاشة البداية أو عبر مسح QR (?mode=feud-player&room=XXXX)
 * - يدعم وضع الجهاز الواحد (بدون إنترنت / مقدم فقط) كخيار ثانوي سريع
 * - لوحة استوديو ببطاقات 3D Flip، تأثير Spotlight، نقاط الجولة (Round Pot)، نظام الأخطاء والسرقة (Strikes & Steal)، والجولة المضاعفة x2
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

  class FamilyFeudController {
    constructor() {
      this.modalEl = null;
      this.bodyEl = null;
      this.isOpenFlag = false;
      this.fullDisplayMode = false;

      // وضع الدخول في شاشة البداية: "host" (إنشاء غرفة) | "join" (انضمام لغرفة كلاعب) | "local" (جهاز واحد بدون إنترنت)
      this.entryTab = "host";

      // إعدادات المباراة
      this.config = {
        teamNames: ["الفريق الأول", "الفريق الثاني"],
        totalRounds: 5, // 3 | 5 | 7
        doubleFinalRound: true
      };

      // حالة الغرفة اللاسلكية
      this.room = {
        active: false,
        connected: false,
        roomCode: "",
        playerUrl: "",
        playersMap: {},
        feedback: "",
        feedbackKind: "info"
      };
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";

      // حالة المباراة والجولة
      this.phase = "setup"; // setup | faceoff | board | steal | round_end | game_over
      this.scores = [0, 0];
      this.deck = [];
      this.roundIndex = 0;
      this.round = null;
      this._strikeOverlayTimer = null;
      this._showingStrikeCount = 0;
      this._shakingBoard = false;
      this._lastHandledBuzzTs = 0;
      this._sheetsSynced = false;
    }

    init() {
      this.modalEl = document.getElementById("family-feud-modal");
      this.bodyEl = document.getElementById("family-feud-body");
      const closeBtn = document.getElementById("btn-close-family-feud");
      const fullBtn = document.getElementById("btn-feud-full-display");
      const exitFullBtn = document.getElementById("btn-feud-exit-full-display");

      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      if (fullBtn) fullBtn.addEventListener("click", () => this.toggleFullDisplay(true));
      if (exitFullBtn) exitFullBtn.addEventListener("click", () => this.toggleFullDisplay(false));

      window.addEventListener("beforeunload", () => {
        if (this.room.active && window.SeenJeemFamilyFeudSync) {
          window.SeenJeemFamilyFeudSync.disconnect();
        }
      });
    }

    isOpen() {
      return this.isOpenFlag;
    }

    open() {
      if (!this.modalEl) this.init();
      if (!this.modalEl) return;
      this.isOpenFlag = true;
      this.modalEl.classList.add("open");
      this.modalEl.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";

      // جلب أسئلة ورقة FeudQuestions في الخلفية (NetworkFirst مع fallback للملف المبدئي)
      if (!this._sheetsSynced && window.SeenJeemFamilyFeudBank) {
        this._sheetsSynced = true;
        window.SeenJeemFamilyFeudBank.syncFromGoogleSheets()
          .then(() => {
            if (this.isOpenFlag && this.phase === "setup") this._render();
          })
          .catch(() => {});
      }

      this._render();
    }

    async close() {
      this._clearStrikeTimer();
      this.toggleFullDisplay(false);
      if (this.room.active) {
        await this.closeRoom();
      } else if (window.SeenJeemFamilyFeudSync) {
        window.SeenJeemFamilyFeudSync.disconnect();
      }
      this.isOpenFlag = false;
      if (this.modalEl) {
        this.modalEl.classList.remove("open");
        this.modalEl.setAttribute("aria-hidden", "true");
      }
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) document.body.style.overflow = "";
    }

    toggleFullDisplay(force = null) {
      const next = typeof force === "boolean" ? force : !this.fullDisplayMode;
      this.fullDisplayMode = next;
      if (this.modalEl) this.modalEl.classList.toggle("is-clean-tv-mode", next);
      const exitBtn = document.getElementById("btn-feud-exit-full-display");
      if (exitBtn) exitBtn.hidden = !next;
    }

    _toast(msg, kind = "info") {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, kind);
      }
    }

    _playSfx(method, ...args) {
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio[method] === "function") {
        window.SeenJeemAudio[method](...args);
      }
    }

    _clearStrikeTimer() {
      if (this._strikeOverlayTimer) {
        clearTimeout(this._strikeOverlayTimer);
        this._strikeOverlayTimer = null;
      }
      this._showingStrikeCount = 0;
      this._shakingBoard = false;
    }

    _getTeamPlayers(teamIdx) {
      const map = this.room.playersMap || {};
      return Object.values(map)
        .filter((p) => {
          if (!p || !p.uid || !p.name) return false;
          const pTeam = p.teamIdx !== undefined ? Number(p.teamIdx) : Number(p.team);
          return pTeam === teamIdx;
        })
        .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));
    }

    _getQrSvg() {
      if (!this.room.playerUrl || !window.SeenJeemQR) return "";
      if (this._qrCacheUrl !== this.room.playerUrl) {
        this._qrCacheUrl = this.room.playerUrl;
        this._qrCacheSvg = window.SeenJeemQR.toSVG(this.room.playerUrl, {
          size: 172,
          margin: 3,
          ariaLabel: `QR غرفة تحدي الجمهور ${this.room.roomCode}`
        });
      }
      return this._qrCacheSvg;
    }

    _buildPublicState() {
      const r = this.round;
      const answersSanitized =
        r && Array.isArray(r.answers)
          ? r.answers.map((ans, idx) => ({
              rank: idx + 1,
              revealed: Boolean(ans.revealed),
              text: ans.revealed ? ans.text : null,
              points: ans.revealed ? ans.points : null
            }))
          : [];

      return {
        phase: this.phase,
        buzzOpen: this.phase === "faceoff" && !(r && r.buzzWinner),
        teamNames: this.config.teamNames.slice(),
        scores: this.scores.slice(),
        totalRounds: this.config.totalRounds,
        doubleFinalRound: Boolean(this.config.doubleFinalRound),
        roundIndex: this.roundIndex,
        roundNumber: this.roundIndex + 1,
        roundKey: r ? r.roundKey : "",
        question: r ? r.question : "",
        multiplier: r ? r.multiplier : 1,
        roundPot: r ? r.roundPot : 0,
        activeTeamIdx: r ? r.activeTeamIdx : null,
        stealTeamIdx: r ? r.stealTeamIdx : null,
        strikes: r ? r.strikes : 0,
        awardedToTeam: r ? r.awardedToTeam : null,
        buzzWinner: r ? r.buzzWinner : null,
        answers: answersSanitized,
        updatedAt: Date.now()
      };
    }

    _buildHostPrivate() {
      const r = this.round;
      return {
        roundKey: r ? r.roundKey : "",
        questionId: r ? r.id : "",
        allAnswers:
          r && Array.isArray(r.answers)
            ? r.answers.map((ans, idx) => ({
                rank: idx + 1,
                text: ans.text,
                points: ans.points,
                revealed: Boolean(ans.revealed)
              }))
            : [],
        updatedAt: Date.now()
      };
    }

    _syncPublicState() {
      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        window.SeenJeemFamilyFeudSync.publishPublicState(this._buildPublicState());
        if (typeof window.SeenJeemFamilyFeudSync.publishHostPrivate === "function") {
          window.SeenJeemFamilyFeudSync.publishHostPrivate(this._buildHostPrivate());
        }
      }
    }

    /* =========================================================
       إدارة غرفة Firebase (/feudRooms/{roomCode})
       ========================================================= */
    async createRoom() {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync) return;
      if (!sync.isConfigured()) {
        this.room.feedbackKind = "warning";
        this.room.feedback = "⚠️ خدمة غرف اللعب غير مفعّلة حالياً — يمكنك استخدام «وضع الجهاز الواحد» بالأسفل.";
        this._render();
        return;
      }

      this.room.feedbackKind = "info";
      this.room.feedback = "⏳ جاري إنشاء غرفة «تحدي الجمهور» وتوليد رمز من 4 أحرف + QR...";
      this._render();

      try {
        const info = await sync.createRoom({
          initialPublicState: this._buildPublicState(),
          initialHostPrivate: this._buildHostPrivate(),
          onPlayers: (map) => {
            this.room.playersMap = map && typeof map === "object" ? map : {};
            if (this.phase === "setup") this._render();
          },
          onBuzzerWinner: (winnerData) => {
            this._handleIncomingBuzz(winnerData);
          },
          onConnectionState: (isConn) => {
            this.room.connected = isConn;
            if (this.phase === "setup") this._render();
          }
        });

        this.room.active = true;
        this.room.connected = true;
        this.room.roomCode = info.roomCode;
        this.room.playerUrl = info.playerUrl;
        this.room.playersMap = {};
        this.room.feedbackKind = "success";
        this.room.feedback = `✅ الغرفة ${info.roomCode} جاهزة — اطلب من اللاعبين مسح QR أو إدخال الرمز واختيار فريقهم.`;
        this._render();
        this._toast(`🎤 غرفة تحدي الجمهور (${info.roomCode}) جاهزة!`, "success");
      } catch (err) {
        this.room.feedbackKind = "error";
        const msg = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this.room.feedback = `❌ ${msg}`;
        this._render();
      }
    }

    async closeRoom() {
      const sync = window.SeenJeemFamilyFeudSync;
      if (sync) await sync.closeRoom();
      this.room.active = false;
      this.room.connected = false;
      this.room.roomCode = "";
      this.room.playerUrl = "";
      this.room.playersMap = {};
      this.room.feedback = "";
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";
      if (this.phase !== "setup") {
        this.phase = "setup";
        this.round = null;
      }
      if (this.isOpenFlag) this._render();
    }

    async kickPlayer(uid) {
      if (!this.room.active || !uid || !window.SeenJeemFamilyFeudSync) return;
      const res = await window.SeenJeemFamilyFeudSync.kickPlayer(uid);
      if (res && res.ok) {
        delete this.room.playersMap[uid];
        this._toast("🚫 تم إخراج اللاعب من الغرفة", "warning");
        this._render();
      }
    }

    _handleIncomingBuzz(winnerData) {
      if (this.phase !== "faceoff" || !this.round || !winnerData) return;
      if (!winnerData.uid || !winnerData.name) return;
      if (winnerData.roundKey && winnerData.roundKey !== this.round.roundKey) return;
      if (Number(winnerData.ts) && Number(winnerData.ts) === this._lastHandledBuzzTs) return;

      this._lastHandledBuzzTs = Number(winnerData.ts) || Date.now();
      const rawTeam = winnerData.teamIdx !== undefined ? winnerData.teamIdx : winnerData.team;
      const teamIdx = Number(rawTeam) === 1 ? 1 : 0;
      this.round.buzzWinner = {
        uid: winnerData.uid,
        name: String(winnerData.name),
        team: teamIdx,
        teamIdx,
        teamName: this.config.teamNames[teamIdx] || (teamIdx === 0 ? "الفريق الأول" : "الفريق الثاني"),
        ts: this._lastHandledBuzzTs
      };
      this._playSfx("playBuzzerWin");
      this._syncPublicState();
      this._render();
    }

    /* =========================================================
       منطق الجولات، المواجهة، لوحة الإجابات، الأخطاء والسرقة
       ========================================================= */
    async startMatch() {
      const bank = window.SeenJeemFamilyFeudBank;
      if (!bank) return;

      const t1 = (this.config.teamNames[0] || "").trim() || "الفريق الأول";
      const t2 = (this.config.teamNames[1] || "").trim() || "الفريق الثاني";
      this.config.teamNames = [t1, t2];

      const deck = bank.drawQuestionsForMatch(this.config.totalRounds);
      if (!deck || deck.length === 0) {
        this._toast("لا توجد أسئلة متوفرة في بنك تحدي الجمهور!", "warning");
        return;
      }

      if (window.AdInterstitialModal) {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "تحدي الجمهور" });
        if (!proceed) return;
      }

      this.deck = deck;
      this.scores = [0, 0];
      this.roundIndex = 0;
      await this._loadRound(0);
    }

    async _loadRound(idx) {
      const q = this.deck[idx];
      if (!q) {
        this._finishMatch();
        return;
      }

      if (window.SeenJeemFamilyFeudBank) {
        window.SeenJeemFamilyFeudBank.markQuestionPlayed(q.id);
      }

      const isFinalRound = idx === this.deck.length - 1;
      const multiplier = isFinalRound && this.config.doubleFinalRound ? 2 : 1;
      const roundKey = `r${idx + 1}_${Date.now().toString(36)}`;

      this.roundIndex = idx;
      this._lastHandledBuzzTs = 0;
      this._clearStrikeTimer();

      this.round = {
        id: q.id,
        roundKey,
        question: q.question,
        answers: q.answers.map((a) => ({
          text: a.text,
          points: Number(a.points) || 0,
          revealed: false
        })),
        multiplier,
        roundPot: 0,
        activeTeamIdx: null,
        stealTeamIdx: null,
        strikes: 0,
        awardedToTeam: null,
        buzzWinner: null
      };

      this.phase = "faceoff";
      if (multiplier === 2) {
        this._playSfx("playDoubleArm", true);
      } else {
        this._playSfx("playReveal");
      }

      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        await window.SeenJeemFamilyFeudSync.clearBuzzerWinner();
      }

      this._syncPublicState();
      this._render();
    }

    async reopenBuzz() {
      if (!this.round || this.phase !== "faceoff") return;
      const nextKey = `r${this.roundIndex + 1}_${Date.now().toString(36)}`;
      this.round.roundKey = nextKey;
      this.round.buzzWinner = null;
      this._lastHandledBuzzTs = 0;
      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        await window.SeenJeemFamilyFeudSync.clearBuzzerWinner();
      }
      this._playSfx("playTileOpen");
      this._syncPublicState();
      this._render();
    }

    async beginBoardPlay(controllingTeamIdx) {
      if (!this.round) return;
      const idx = Number(controllingTeamIdx) === 1 ? 1 : 0;
      this.round.activeTeamIdx = idx;
      this.round.stealTeamIdx = null;
      this.round.strikes = 0;
      this.phase = "board";

      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        await window.SeenJeemFamilyFeudSync.clearBuzzerWinner();
      }

      this._playSfx("playTileOpen");
      this._syncPublicState();
      this._render();
    }

    revealAnswer(answerIdx) {
      if (!this.round || (this.phase !== "board" && this.phase !== "steal" && this.phase !== "round_end")) return;
      const ans = this.round.answers[answerIdx];
      if (!ans || ans.revealed) return;

      ans.revealed = true;
      // تُضاف النقاط فوراً لنقاط الجولة ما دامت الجولة لم تُمنح بعد
      if (this.round.awardedToTeam === null && this.phase !== "round_end") {
        this.round.roundPot += ans.points * this.round.multiplier;
        this._playSfx("playScore", true);
      } else {
        this._playSfx("playReveal");
      }

      this._syncPublicState();
      this._render();
    }

    revealAllRemainingAnswers() {
      if (!this.round) return;
      let anyFlipped = false;
      this.round.answers.forEach((ans) => {
        if (!ans.revealed) {
          ans.revealed = true;
          anyFlipped = true;
        }
      });
      if (anyFlipped) {
        this._playSfx("playReveal");
        this._syncPublicState();
        this._render();
      }
    }

    triggerStrike() {
      if (!this.round || (this.phase !== "board" && this.phase !== "steal")) return;

      if (this.phase === "steal") {
        // خطأ في محاولة السرقة -> عرض X حمراء وإعادة النقاط تلقائياً كخيار واضح للمقدم
        this._showBigStrikeFeedback(1);
        this._playSfx("playWrongAnswer");
        this._toast(`❌ فشلت محاولة السرقة! يمكنك الآن منح النقاط لـ «${this.config.teamNames[this.round.activeTeamIdx]}».`, "warning");
        this._syncPublicState();
        this._render();
        return;
      }

      const nextStrikes = Math.min(3, this.round.strikes + 1);
      this.round.strikes = nextStrikes;
      this._showBigStrikeFeedback(nextStrikes);
      this._playSfx("playWrongAnswer");

      if (nextStrikes >= 3) {
        this.phase = "steal";
        this.round.stealTeamIdx = this.round.activeTeamIdx === 0 ? 1 : 0;
        setTimeout(() => this._playSfx("playStealAlert"), 450);
        this._toast(`⚡ 3 أخطاء! فرصة السرقة الآن لـ «${this.config.teamNames[this.round.stealTeamIdx]}»!`, "warning");
      }

      this._syncPublicState();
      this._render();
    }

    _showBigStrikeFeedback(strikeCount) {
      this._clearStrikeTimer();
      this._showingStrikeCount = Math.max(1, Math.min(3, Number(strikeCount) || 1));
      this._shakingBoard = true;
      this._strikeOverlayTimer = setTimeout(() => {
        this._showingStrikeCount = 0;
        this._shakingBoard = false;
        const overlay = document.getElementById("ff-strike-overlay");
        if (overlay) overlay.remove();
        const board = document.getElementById("ff-studio-stage");
        if (board) board.classList.remove("is-shaking");
      }, 1100);
    }

    awardRoundPot(teamIdx) {
      if (!this.round) return;
      const idx = Number(teamIdx) === 1 ? 1 : 0;
      if (this.round.awardedToTeam !== null) {
        this._toast("تم منح نقاط هذه الجولة بالفعل!", "info");
        return;
      }
      this.scores[idx] += this.round.roundPot;
      this.round.awardedToTeam = idx;
      this.phase = "round_end";
      this._playSfx("playApplause");
      this._toast(`🏆 تمت إضافة ${this.round.roundPot} نقطة إلى «${this.config.teamNames[idx]}»!`, "success");
      this._syncPublicState();
      this._render();
    }

    async nextRound() {
      if (this.roundIndex + 1 >= this.deck.length) {
        this._finishMatch();
        return;
      }
      await this._loadRound(this.roundIndex + 1);
    }

    _finishMatch() {
      this.phase = "game_over";
      this._clearStrikeTimer();
      this._playSfx("playVictory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }
      this._syncPublicState();
      this._render();
    }

    /* =========================================================
       رسم الواجهة الكاملة
       ========================================================= */
    _render() {
      if (!this.bodyEl) return;

      if (this.phase === "setup") {
        this.bodyEl.innerHTML = this._renderSetupHtml();
        this._bindSetupEvents();
      } else if (this.phase === "faceoff") {
        this.bodyEl.innerHTML = this._renderFaceOffHtml();
        this._bindFaceOffEvents();
      } else if (this.phase === "board" || this.phase === "steal" || this.phase === "round_end") {
        this.bodyEl.innerHTML = this._renderBoardHtml();
        this._bindBoardEvents();
      } else if (this.phase === "game_over") {
        this.bodyEl.innerHTML = this._renderGameOverHtml();
        this._bindGameOverEvents();
      }
    }

    _renderSetupHtml() {
      const bank = window.SeenJeemFamilyFeudBank;
      const stats = bank ? bank.getStats() : { total: 25, played: 0, remaining: 25, source: "builtin" };
      const team0Players = this._getTeamPlayers(0);
      const team1Players = this._getTeamPlayers(1);
      const totalPlayers = team0Players.length + team1Players.length;
      const qrSvg = this._getQrSvg();

      const settingsBlockHtml = `
        <div class="ff-settings-grid">
          <div class="ff-setting-card">
            <label class="ff-label" for="ff-team1-input">🔵 اسم الفريق الأول:</label>
            <input type="text" id="ff-team1-input" class="text-input" maxlength="24" value="${escapeHtml(this.config.teamNames[0])}" placeholder="الفريق الأول" />
          </div>
          <div class="ff-setting-card">
            <label class="ff-label" for="ff-team2-input">🟠 اسم الفريق الثاني:</label>
            <input type="text" id="ff-team2-input" class="text-input" maxlength="24" value="${escapeHtml(this.config.teamNames[1])}" placeholder="الفريق الثاني" />
          </div>
          <div class="ff-setting-card">
            <span class="ff-label">🔢 عدد الجولات:</span>
            <div class="bs-pills-row">
              ${[3, 5, 7]
                .map(
                  (n) =>
                    `<button type="button" class="tactical-opt-btn${this.config.totalRounds === n ? " active" : ""}" data-ff-rounds="${n}">${n} جولات</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="ff-setting-card">
            <span class="ff-label">⚡ الجولة الأخيرة المضاعفة (x2):</span>
            <div class="bs-pills-row">
              <button type="button" id="ff-btn-toggle-double" class="tactical-opt-btn${this.config.doubleFinalRound ? " active" : ""}">
                ${this.config.doubleFinalRound ? "⚡ مفعّلة (نقاط x2)" : "معطّلة (نقاط عادية)"}
              </button>
            </div>
          </div>
        </div>
        <div class="bs-word-counter-bar">
          <span>📋 بنك الأسئلة الاستطلاعية (${stats.source === "sheets" ? "المحدّث" : "المدمج"}): متبقي <strong>${stats.remaining}</strong> من <strong>${stats.total}</strong> سؤال جديد</span>
          <button type="button" id="ff-btn-reset-history" class="btn btn-ghost btn-xxs">🔄 تصفير السجل</button>
        </div>
      `;

      let tabBodyHtml = "";

      if (this.entryTab === "host") {
        tabBodyHtml = `
          <section class="bs-section">
            <div class="bs-sec-head">
              <h3>📡 غرفة اللعب الجماعي</h3>
              <span class="dual-status-pill ${this.room.active && this.room.connected ? "is-connected" : "is-single"}">
                ${!this.room.active ? "⚪ لم تُفتح بعد" : this.room.connected ? `🟢 متصلة (${this.room.roomCode})` : "🟡 يعيد الاتصال..."}
              </span>
            </div>
            ${this.room.feedback ? `<div class="wireless-feedback-box is-${escapeHtml(this.room.feedbackKind)}">${escapeHtml(this.room.feedback)}</div>` : ""}
            ${
              !this.room.active
                ? `
                  ${settingsBlockHtml}
                  <div class="ff-cta-row">
                    <button type="button" id="ff-btn-create-room" class="btn btn-primary btn-lg">📡 إنشاء غرفة وتوليد رمز QR الآن</button>
                  </div>
                `
                : `
                  <div class="ff-lobby-grid">
                    <div class="ff-lobby-qr-box">
                      <div class="wireless-qr-svg-wrap">${qrSvg}</div>
                      <div class="ff-room-code-big">${escapeHtml(this.room.roomCode)}</div>
                      <div class="wireless-qr-actions">
                        <button type="button" id="ff-btn-copy-link" class="btn btn-ghost btn-xxs">📋 نسخ رابط الانضمام</button>
                        <a href="${escapeHtml(this.room.playerUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xxs">↗️ فتح شاشة لاعب</a>
                        <button type="button" id="ff-btn-close-room" class="btn btn-danger-outline btn-xxs">🔴 إغلاق الغرفة</button>
                      </div>
                    </div>
                    <div class="ff-lobby-teams-col">
                      <div class="ff-teams-roster-grid">
                        <div class="ff-roster-box is-team-0">
                          <h4>🔵 ${escapeHtml(this.config.teamNames[0])} (${team0Players.length})</h4>
                          ${
                            team0Players.length === 0
                              ? `<div class="ff-roster-empty">بانتظار لاعبي الفريق الأول...</div>`
                              : team0Players
                                  .map(
                                    (p) =>
                                      `<div class="ff-roster-item"><span>📱 ${escapeHtml(p.name)}</span><button type="button" class="bs-chip-del" data-ff-kick="${escapeHtml(p.uid)}" title="إخراج">✕</button></div>`
                                  )
                                  .join("")
                          }
                        </div>
                        <div class="ff-roster-box is-team-1">
                          <h4>🟠 ${escapeHtml(this.config.teamNames[1])} (${team1Players.length})</h4>
                          ${
                            team1Players.length === 0
                              ? `<div class="ff-roster-empty">بانتظار لاعبي الفريق الثاني...</div>`
                              : team1Players
                                  .map(
                                    (p) =>
                                      `<div class="ff-roster-item"><span>📱 ${escapeHtml(p.name)}</span><button type="button" class="bs-chip-del" data-ff-kick="${escapeHtml(p.uid)}" title="إخراج">✕</button></div>`
                                  )
                                  .join("")
                          }
                        </div>
                      </div>
                      ${settingsBlockHtml}
                    </div>
                  </div>
                  <div class="ff-cta-row">
                    <button type="button" id="ff-btn-start-match" class="btn btn-primary btn-lg">
                      🚀 ابدأ «تحدي الجمهور» (${totalPlayers} لاعب متصل • ${this.config.totalRounds} جولات)
                    </button>
                  </div>
                `
            }
          </section>
        `;
      } else if (this.entryTab === "join") {
        tabBodyHtml = `
          <section class="bs-section ff-join-inline-section">
            <div class="bs-sec-head">
              <h3>📱 انضمام لغرفة قائمة كلاعب (موبايل)</h3>
            </div>
            <p class="bs-hint">أدخل رمز الغرفة المكوّن من 4 أحرف الظاهر على الشاشة الرئيسية، اكتب اسمك، واختر فريقك للدخول إلى الجرس السريع ولوحة الإجابات الحية.</p>
            <div class="ff-settings-grid">
              <div class="ff-setting-card">
                <label class="ff-label" for="ff-inline-room-code">🔑 رمز الغرفة (4 أحرف):</label>
                <input type="text" id="ff-inline-room-code" class="text-input ff-code-input" maxlength="4" placeholder="مثال: KMRV" autocomplete="off" autocapitalize="characters" />
              </div>
              <div class="ff-setting-card">
                <label class="ff-label" for="ff-inline-player-name">👤 اسمك:</label>
                <input type="text" id="ff-inline-player-name" class="text-input" maxlength="24" placeholder="اكتب اسمك هنا..." autocomplete="off" />
              </div>
            </div>
            <div class="ff-inline-team-row">
              <button type="button" class="btn btn-secondary ff-inline-team-btn active" data-ff-inline-team="0">🔵 الانضمام للفريق الأول</button>
              <button type="button" class="btn btn-secondary ff-inline-team-btn" data-ff-inline-team="1">🟠 الانضمام للفريق الثاني</button>
            </div>
            <div class="ff-cta-row">
              <button type="button" id="ff-btn-open-player-mode" class="btn btn-primary btn-lg">🔔 دخول الغرفة الآن ←</button>
            </div>
          </section>
        `;
      } else {
        tabBodyHtml = `
          <section class="bs-section">
            <div class="bs-sec-head">
              <h3>🖥️ وضع الجهاز الواحد (بدون إنترنت / مقدم فقط)</h3>
              <span class="dual-status-pill is-connected">⚡ جاهز فوراً</span>
            </div>
            <p class="bs-hint">مثالي للعب السريع على شاشة واحدة أو تلفزيون دون الحاجة لربط هواتف اللاعبين.</p>
            ${settingsBlockHtml}
            <div class="ff-cta-row">
              <button type="button" id="ff-btn-start-local" class="btn btn-primary btn-lg">
                🚀 ابدأ المباراة الآن (${this.config.totalRounds} جولات)
              </button>
            </div>
          </section>
        `;
      }

      return `
        <div class="ff-setup-wrap">
          <div class="bs-mode-switch ff-entry-tabs" role="tablist" aria-label="طريقة لعب تحدي الجمهور">
            <button type="button" class="bs-mode-tab${this.entryTab === "host" ? " active" : ""}" data-ff-tab="host">
              🎬 إنشاء غرفة (المقدم / الشاشة)
            </button>
            <button type="button" class="bs-mode-tab${this.entryTab === "join" ? " active" : ""}" data-ff-tab="join">
              📱 انضمام لغرفة (لاعب)
            </button>
            <button type="button" class="bs-mode-tab${this.entryTab === "local" ? " active" : ""}" data-ff-tab="local">
              🖥️ جهاز واحد (بدون إنترنت)
            </button>
          </div>
          ${tabBodyHtml}
        </div>
      `;
    }

    _bindSetupEvents() {
      this.bodyEl.querySelectorAll("[data-ff-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextTab = btn.dataset.ffTab || "host";
          if (this.entryTab === nextTab) return;
          this.entryTab = nextTab;
          this._render();
        });
      });

      const t1 = document.getElementById("ff-team1-input");
      const t2 = document.getElementById("ff-team2-input");
      if (t1) {
        t1.addEventListener("input", () => {
          this.config.teamNames[0] = t1.value || "الفريق الأول";
          this._syncPublicState();
        });
      }
      if (t2) {
        t2.addEventListener("input", () => {
          this.config.teamNames[1] = t2.value || "الفريق الثاني";
          this._syncPublicState();
        });
      }

      this.bodyEl.querySelectorAll("[data-ff-rounds]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = Number(btn.dataset.ffRounds);
          if ([3, 5, 7].includes(n)) {
            this.config.totalRounds = n;
            this._syncPublicState();
            this._render();
          }
        });
      });

      const dblBtn = document.getElementById("ff-btn-toggle-double");
      if (dblBtn) {
        dblBtn.addEventListener("click", () => {
          this.config.doubleFinalRound = !this.config.doubleFinalRound;
          this._syncPublicState();
          this._render();
        });
      }

      const rstHistBtn = document.getElementById("ff-btn-reset-history");
      if (rstHistBtn) {
        rstHistBtn.addEventListener("click", () => {
          if (window.SeenJeemFamilyFeudBank) {
            window.SeenJeemFamilyFeudBank.resetPlayedHistory();
            this._toast("🔄 تم تصفير سجل أسئلة تحدي الجمهور!", "info");
            this._render();
          }
        });
      }

      const createBtn = document.getElementById("ff-btn-create-room");
      if (createBtn) createBtn.addEventListener("click", () => this.createRoom());

      const closeRoomBtn = document.getElementById("ff-btn-close-room");
      if (closeRoomBtn) closeRoomBtn.addEventListener("click", () => this.closeRoom());

      const copyBtn = document.getElementById("ff-btn-copy-link");
      if (copyBtn) {
        copyBtn.addEventListener("click", () => {
          if (this.room.playerUrl) {
            navigator.clipboard?.writeText(this.room.playerUrl).then(() => {
              this._toast("📋 تم نسخ رابط انضمام اللاعبين!", "success");
            });
          }
        });
      }

      this.bodyEl.querySelectorAll("[data-ff-kick]").forEach((btn) => {
        btn.addEventListener("click", () => this.kickPlayer(btn.dataset.ffKick));
      });

      const startMatchBtn = document.getElementById("ff-btn-start-match");
      if (startMatchBtn) startMatchBtn.addEventListener("click", () => this.startMatch());

      const startLocalBtn = document.getElementById("ff-btn-start-local");
      if (startLocalBtn) {
        startLocalBtn.addEventListener("click", async () => {
          if (this.room.active) await this.closeRoom();
          this.startMatch();
        });
      }

      // الانضمام المباشر كلاعب من شاشة البداية
      let selectedInlineTeam = 0;
      this.bodyEl.querySelectorAll("[data-ff-inline-team]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedInlineTeam = Number(btn.dataset.ffInlineTeam) === 1 ? 1 : 0;
          this.bodyEl.querySelectorAll("[data-ff-inline-team]").forEach((b) => {
            b.classList.toggle("active", Number(b.dataset.ffInlineTeam) === selectedInlineTeam);
          });
        });
      });
      const openPlayerBtn = document.getElementById("ff-btn-open-player-mode");
      if (openPlayerBtn) {
        openPlayerBtn.addEventListener("click", () => {
          const code = (document.getElementById("ff-inline-room-code")?.value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
          const name = (document.getElementById("ff-inline-player-name")?.value || "").trim();
          if (code.length !== 4) {
            this._toast("⚠️ يرجى إدخال رمز غرفة صحيح مكوّن من 4 أحرف إنجليزية", "warning");
            return;
          }
          try {
            const u = new URL(window.location.href);
            u.search = "";
            u.searchParams.set("mode", "feud-player");
            u.searchParams.set("room", code);
            if (name) u.searchParams.set("name", name);
            u.searchParams.set("team", String(selectedInlineTeam));
            window.location.href = u.toString();
          } catch (_err) {
            window.location.search = `?mode=feud-player&room=${encodeURIComponent(code)}&team=${selectedInlineTeam}`;
          }
        });
      }
    }

    _renderStudioScoreHeader() {
      const r = this.round || { roundPot: 0, multiplier: 1, activeTeamIdx: null, stealTeamIdx: null };
      const spotTeam = this.phase === "steal" ? r.stealTeamIdx : r.activeTeamIdx;
      return `
        <div class="ff-scoreboard-bar">
          <div class="ff-team-pillar is-team-0${spotTeam === 0 ? " has-spotlight" : ""}">
            <span class="ff-team-label">🔵 ${escapeHtml(this.config.teamNames[0])}</span>
            <strong class="ff-team-score">${this.scores[0]}</strong>
            ${spotTeam === 0 ? `<span class="ff-spot-badge">${this.phase === "steal" ? "⚡ دور السرقة" : "🔦 الدور الآن"}</span>` : ""}
          </div>

          <div class="ff-pot-center">
            <span class="ff-pot-label">نقاط الجولة</span>
            <strong class="ff-pot-value">${r.roundPot}</strong>
            ${r.multiplier > 1 ? `<span class="ff-double-badge">⚡ مضاعفة x${r.multiplier}</span>` : `<span class="ff-round-pill">الجولة ${this.roundIndex + 1} / ${this.deck.length}</span>`}
          </div>

          <div class="ff-team-pillar is-team-1${spotTeam === 1 ? " has-spotlight" : ""}">
            <span class="ff-team-label">🟠 ${escapeHtml(this.config.teamNames[1])}</span>
            <strong class="ff-team-score">${this.scores[1]}</strong>
            ${spotTeam === 1 ? `<span class="ff-spot-badge">${this.phase === "steal" ? "⚡ دور السرقة" : "🔦 الدور الآن"}</span>` : ""}
          </div>
        </div>
      `;
    }

    _renderFaceOffHtml() {
      const r = this.round;
      const bw = r.buzzWinner;
      return `
        <div class="ff-studio-stage">
          ${this._renderStudioScoreHeader()}

          <div class="ff-faceoff-card">
            <div class="ff-phase-tag">⚡ مرحلة المواجهة (Face-Off)${r.multiplier > 1 ? " • نقاط مضاعفة x2!" : ""}</div>
            <h2 class="ff-question-banner">${escapeHtml(r.question)}</h2>

            ${
              this.room.active
                ? bw
                  ? `
                    <div class="ff-buzz-winner-box is-team-${bw.teamIdx}">
                      <div class="ff-buzz-winner-icon">🔔</div>
                      <div class="ff-buzz-winner-eyebrow">أسرع ضغطة جرس!</div>
                      <div class="ff-buzz-winner-name">${escapeHtml(bw.name)}</div>
                      <div class="ff-buzz-winner-team">${bw.teamIdx === 0 ? "🔵" : "🟠"} ${escapeHtml(bw.teamName)}</div>
                    </div>
                    <div class="ff-faceoff-actions">
                      <button type="button" id="ff-btn-start-winner-team" class="btn btn-primary btn-lg" data-ff-pick-team="${bw.teamIdx}">
                        ✅ يبدأ اللعب: ${escapeHtml(bw.teamName)} ←
                      </button>
                      <button type="button" id="ff-btn-reopen-buzz" class="btn btn-amber btn-sm">🔄 إعادة فتح الجرس</button>
                    </div>
                  `
                  : `
                    <div class="ff-buzz-waiting-box">
                      <div class="ff-buzz-pulse-ring">🔔</div>
                      <strong>الجرس مفتوح الآن على هواتف اللاعبين!</strong>
                      <span>أول ضغطة تُسجّل لحظياً وتقفل الجرس عن البقية.</span>
                    </div>
                  `
                : `<p class="ff-local-hint">اطرح السؤال على ممثّلَي الفريقين، ثم اختر الفريق الذي فاز بالمواجهة لبدء اللعب على اللوحة:</p>`
            }

            <div class="ff-manual-team-pick">
              <button type="button" class="btn btn-secondary btn-sm" data-ff-pick-team="0">🔵 يبدأ «${escapeHtml(this.config.teamNames[0])}»</button>
              <button type="button" class="btn btn-secondary btn-sm" data-ff-pick-team="1">🟠 يبدأ «${escapeHtml(this.config.teamNames[1])}»</button>
            </div>
          </div>
        </div>
      `;
    }

    _bindFaceOffEvents() {
      this.bodyEl.querySelectorAll("[data-ff-pick-team]").forEach((btn) => {
        btn.addEventListener("click", () => this.beginBoardPlay(Number(btn.dataset.ffPickTeam)));
      });
      const reopenBtn = document.getElementById("ff-btn-reopen-buzz");
      if (reopenBtn) reopenBtn.addEventListener("click", () => this.reopenBuzz());
    }

    _renderBoardHtml() {
      const r = this.round;
      const isSteal = this.phase === "steal";
      const isAwarded = r.awardedToTeam !== null;
      const isLastRound = this.roundIndex + 1 >= this.deck.length;
      const unrevealedCount = r.answers.filter((a) => !a.revealed).length;

      const strikesHtml = [0, 1, 2]
        .map((i) => `<span class="ff-strike-slot${i < r.strikes ? " is-hit" : ""}" aria-hidden="true">✕</span>`)
        .join("");

      const cardsHtml = r.answers
        .map((ans, idx) => {
          const ptsShown = ans.points * r.multiplier;
          return `
            <button
              type="button"
              class="ff-answer-card${ans.revealed ? " is-flipped" : ""}"
              data-ff-answer-idx="${idx}"
              aria-pressed="${String(ans.revealed)}"
            >
              <div class="ff-answer-inner">
                <div class="ff-answer-face ff-answer-front">
                  <span class="ff-rank-badge">${idx + 1}</span>
                  <span class="ff-front-dots" aria-hidden="true">• • • • •</span>
                  <span class="ff-front-hint">اضغط للكشف</span>
                </div>
                <div class="ff-answer-face ff-answer-back">
                  <span class="ff-back-rank">${idx + 1}</span>
                  <span class="ff-back-text">${escapeHtml(ans.text)}</span>
                  <span class="ff-back-pts">${ptsShown}</span>
                </div>
              </div>
            </button>
          `;
        })
        .join("");

      const bigStrikeOverlay =
        this._showingStrikeCount > 0
          ? `<div id="ff-strike-overlay" class="ff-strike-overlay" aria-live="assertive">
              <div class="ff-strike-x-row">${"✕".repeat(this._showingStrikeCount)}</div>
            </div>`
          : "";

      return `
        <div id="ff-studio-stage" class="ff-studio-stage${this._shakingBoard ? " is-shaking" : ""}${isSteal ? " is-steal-mode" : ""}">
          ${bigStrikeOverlay}
          ${this._renderStudioScoreHeader()}

          <div class="ff-question-strip">
            <h2 class="ff-question-text">${escapeHtml(r.question)}</h2>
            <div class="ff-strikes-strip" aria-label="الأخطاء: ${r.strikes} من 3">${strikesHtml}</div>
          </div>

          ${
            isSteal
              ? `<div class="ff-steal-banner">⚡ 3 أخطاء! فرصة السرقة الآن لـ «${escapeHtml(this.config.teamNames[r.stealTeamIdx])}» — إجابة واحدة صحيحة تسرق ${r.roundPot} نقطة!</div>`
              : ""
          }
          ${
            isAwarded
              ? `<div class="ff-awarded-banner">🏆 تم منح ${r.roundPot} نقطة إلى «${escapeHtml(this.config.teamNames[r.awardedToTeam])}»!</div>`
              : ""
          }

          <div class="ff-answers-grid">${cardsHtml}</div>

          <!-- لوحة تحكم المقدم -->
          <div class="ff-host-controls">
            <button type="button" id="ff-btn-strike" class="btn btn-danger ff-strike-btn" ${isAwarded ? "disabled" : ""}>
              ❌ إجابة خاطئة (${r.strikes}/3)
            </button>
            <button type="button" id="ff-btn-award-0" class="btn btn-primary btn-sm" ${isAwarded ? "disabled" : ""}>
              🏆 منح نقاط الجولة لـ ${escapeHtml(this.config.teamNames[0])}
            </button>
            <button type="button" id="ff-btn-award-1" class="btn btn-amber btn-sm" ${isAwarded ? "disabled" : ""}>
              🏆 منح نقاط الجولة لـ ${escapeHtml(this.config.teamNames[1])}
            </button>
            <button type="button" id="ff-btn-reveal-rest" class="btn btn-secondary btn-sm" ${unrevealedCount === 0 ? "disabled" : ""}>
              👁️ كشف باقي الإجابات (${unrevealedCount})
            </button>
            <button type="button" id="ff-btn-next-round" class="btn btn-gold-outline btn-sm">
              ${isLastRound ? "🏆 إعلان البطل النهائي ←" : "➡️ الجولة التالية ←"}
            </button>
          </div>
        </div>
      `;
    }

    _bindBoardEvents() {
      this.bodyEl.querySelectorAll("[data-ff-answer-idx]").forEach((btn) => {
        btn.addEventListener("click", () => this.revealAnswer(Number(btn.dataset.ffAnswerIdx)));
      });
      const strikeBtn = document.getElementById("ff-btn-strike");
      if (strikeBtn) strikeBtn.addEventListener("click", () => this.triggerStrike());
      const aw0 = document.getElementById("ff-btn-award-0");
      if (aw0) aw0.addEventListener("click", () => this.awardRoundPot(0));
      const aw1 = document.getElementById("ff-btn-award-1");
      if (aw1) aw1.addEventListener("click", () => this.awardRoundPot(1));
      const revAll = document.getElementById("ff-btn-reveal-rest");
      if (revAll) revAll.addEventListener("click", () => this.revealAllRemainingAnswers());
      const nextBtn = document.getElementById("ff-btn-next-round");
      if (nextBtn) nextBtn.addEventListener("click", () => this.nextRound());
    }

    _renderGameOverHtml() {
      const s0 = this.scores[0];
      const s1 = this.scores[1];
      const isDraw = s0 === s1;
      const winnerIdx = s0 >= s1 ? 0 : 1;
      const winnerName = this.config.teamNames[winnerIdx];
      return `
        <div class="ff-studio-stage ff-gameover-stage">
          <div class="ff-trophy-hero">🏆</div>
          <div class="ff-phase-tag">نهاية «تحدي الجمهور»</div>
          <h2 class="ff-winner-title">
            ${isDraw ? "🤝 تعادل مثير بين الفريقين!" : `مبروك الفوز لـ «${escapeHtml(winnerName)}»!`}
          </h2>
          <div class="ff-final-scores-row">
            <div class="ff-final-team-card is-team-0${!isDraw && winnerIdx === 0 ? " is-winner" : ""}">
              <span>🔵 ${escapeHtml(this.config.teamNames[0])}</span>
              <strong>${s0} نقطة</strong>
            </div>
            <div class="ff-final-team-card is-team-1${!isDraw && winnerIdx === 1 ? " is-winner" : ""}">
              <span>🟠 ${escapeHtml(this.config.teamNames[1])}</span>
              <strong>${s1} نقطة</strong>
            </div>
          </div>
          <div class="ff-cta-row">
            <button type="button" id="ff-btn-play-again" class="btn btn-primary btn-lg">🔄 مباراة جديدة (أسئلة جديدة)</button>
            <button type="button" id="ff-btn-back-setup" class="btn btn-secondary btn-sm">⚙️ العودة لإعدادات الغرفة</button>
          </div>
        </div>
      `;
    }

    _bindGameOverEvents() {
      const againBtn = document.getElementById("ff-btn-play-again");
      if (againBtn) againBtn.addEventListener("click", () => this.startMatch());
      const backBtn = document.getElementById("ff-btn-back-setup");
      if (backBtn) {
        backBtn.addEventListener("click", () => {
          this.phase = "setup";
          this.round = null;
          this._syncPublicState();
          this._render();
        });
      }
    }
  }

  window.SeenJeemFamilyFeud = new FamilyFeudController();
})();
