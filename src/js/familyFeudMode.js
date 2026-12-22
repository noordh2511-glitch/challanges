/**
 * محرك وواجهة طور «تحدي الجمهور» الكامل (Family Feud — منصة تعليلة)
 * - 5 حزم موضوعية + شامل/عشوائي، مع دعم Google Sheets واستطلاعات الجمهور (Firebase)
 * - مواجهة الجرس (Face-Off Buzzer): عبر هواتف اللاعبين (Firebase runTransaction بالميلي ثانية) أو لوحة المفاتيح (A / L)
 * - نافذة اختيار «العب الجولة (Play)» أو «مرّر للخصم (Pass)» للفائز بالمواجهة
 * - نظام الأخطاء الثلاثة والسرقة التلقائية (3 Strikes & Steal Mode)
 * - مضاعفات النقاط القياسية: الجولة 1-2 (×1)، الجولة 3 (×2)، الجولة 4+ (×3)
 * - الجولة السريعة النهائية (Fast Money): لاعبان × 25 ثانية × 5 أسئلة، إخفاء إجابات اللاعب الأول، زر إجابة مكررة (Duplicate)، وكشف تدريجي نحو 200 نقطة
 * - وضع المقدم المنفصل (Host Mode): الشاشة الرئيسية عرض فقط + رمزا QR منفصلان (للمقدم محمي بـ Token/PIN، وللاعبين للجرس)
 */
(function () {
  "use strict";

  const FAST_MONEY_TARGET = 200;
  const FAST_MONEY_P1_SECONDS = 20;
  const FAST_MONEY_P2_SECONDS = 25;

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeAr(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function getRoundMultiplier(roundIdx) {
    if (roundIdx <= 1) return 1; // الجولة 1 و 2: ×1
    if (roundIdx === 2) return 2; // الجولة 3: ×2
    return 3; // الجولة 4 فأكثر: ×3
  }

  class FamilyFeudController {
    constructor() {
      this.modalEl = null;
      this.bodyEl = null;
      this.isOpenFlag = false;
      this.fullDisplayMode = false;

      // "local" (جهاز واحد — الافتراضي) | "host" (غرفة جماعية / وضع المقدم) | "join" (انضمام كلاعب)
      this.entryTab = "local";

      this.config = {
        teamNames: ["الفريق الأول", "الفريق الثاني"],
        totalRounds: 4, // 4 جولات افتراضياً (×1، ×1، ×2، ×3)
        packId: "all",
        hostMode: false, // وضع المقدم المنفصل (التلفزيون عرض فقط + تحكم من الهاتف عبر QR)
        enableFastMoney: true
      };

      this.room = {
        active: false,
        connected: false,
        roomCode: "",
        hostToken: "",
        hostPin: "",
        playerUrl: "",
        hostUrl: "",
        playersMap: {},
        feedback: "",
        feedbackKind: "info"
      };
      this._qrCache = new Map();

      // setup | faceoff | play_or_pass | board | steal | round_end | fast_money | game_over
      this.phase = "setup";
      this.scores = [0, 0];
      this.deck = [];
      this.roundIndex = 0;
      this.round = null;
      this.fastMoney = null;

      this._strikeOverlayTimer = null;
      this._showingStrikeCount = 0;
      this._duplicateOverlayTimer = null;
      this._showingDuplicateAlert = false;
      this._shakingBoard = false;
      this._lastHandledBuzzTs = 0;
      this._sheetsSynced = false;
      this._fmTimerInterval = null;
      this._keyListenerBound = null;
      this.showSmartMatcher = false;
      this._matcherFeedback = null;
      this._lastMatchedIdx = -1;
      this._fmShowHostOptions = false;
      this._peekActive = false;
      this._peekGlobalCleanup = null;
      this._introActive = false;
      this._introTimer = null;
      this._multBanner = null;
      this._multBannerTimer = null;
      this._lastScorePop = null;
      this._prevRenderedPot = 0;
      this._prevRenderedScores = [0, 0];
      this._odometerRafs = [];
      this._lastRenderedPhase = null;
    }

    init() {
      this.modalEl = document.getElementById("family-feud-modal");
      this.bodyEl = document.getElementById("family-feud-body");
      const closeBtn = document.getElementById("btn-close-family-feud");
      const fullBtn = document.getElementById("btn-feud-full-display");
      const exitFullBtn = document.getElementById("btn-feud-exit-full-display");
      const muteBtn = document.getElementById("btn-feud-mute-toggle");
      const bgmBtn = document.getElementById("btn-feud-bgm-toggle");

      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      if (fullBtn) fullBtn.addEventListener("click", () => this.toggleFullDisplay(true));
      if (exitFullBtn) exitFullBtn.addEventListener("click", () => this.toggleFullDisplay(false));
      if (muteBtn) {
        muteBtn.addEventListener("click", () => {
          if (window.SeenJeemAudio) {
            const nextMuted = !window.SeenJeemAudio.isMuted();
            window.SeenJeemAudio.setMuted(nextMuted, true);
            this._updateMuteBtnUI();
            this._toast(nextMuted ? "🔇 تم كتم المؤثرات الصوتية" : "🔊 تم تفعيل المؤثرات الصوتية", "info");
          }
        });
      }
      if (bgmBtn) {
        bgmBtn.addEventListener("click", () => {
          if (window.SeenJeemAudio && typeof window.SeenJeemAudio.toggleFeudBgmMute === "function") {
            const nextMuted = window.SeenJeemAudio.toggleFeudBgmMute();
            this._updateBgmBtnUI();
            this._toast(nextMuted ? "🔇 تم كتم موسيقى الخلفية" : "🎵 تم تشغيل موسيقى الخلفية", "info");
          }
        });
      }

      this._keyListenerBound = (e) => this._handleKeyboardBuzzer(e);
      window.addEventListener("keydown", this._keyListenerBound);

      window.addEventListener("beforeunload", () => {
        this._persistSession();
        this._stopFastMoneyTimer();
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudBgm === "function") {
          window.SeenJeemAudio.stopFeudBgm();
        }
        if (this.room.active && window.SeenJeemFamilyFeudSync) {
          window.SeenJeemFamilyFeudSync.disconnect();
        }
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this._persistSession();
      });
      window.addEventListener("pagehide", () => {
        this._persistSession();
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudBgm === "function") {
          window.SeenJeemAudio.stopFeudBgm();
        }
      });
    }

    _persistSession() {
      const store = window.TaaleelahSessionPersistence;
      if (!store || typeof store.save !== "function") return;
      if (!this.isOpenFlag) return;
      if (this.phase === "setup" || this.phase === "game_over") {
        if (this.phase === "game_over") store.clear("family-feud");
        return;
      }
      try {
        const snapshot = {
          entryTab: this.entryTab || "local",
          config: {
            ...this.config,
            teamNames: Array.isArray(this.config.teamNames) ? this.config.teamNames.slice(0, 2) : ["الفريق الأول", "الفريق الثاني"]
          },
          phase: this.phase,
          scores: Array.isArray(this.scores) ? this.scores.slice(0, 2).map((n) => Number(n) || 0) : [0, 0],
          deck: Array.isArray(this.deck) ? JSON.parse(JSON.stringify(this.deck.slice(0, 12))) : [],
          roundIndex: Math.max(0, Math.floor(Number(this.roundIndex) || 0)),
          round: this.round ? JSON.parse(JSON.stringify(this.round)) : null,
          fastMoney: this.fastMoney
            ? {
                ...JSON.parse(JSON.stringify(this.fastMoney)),
                timerRunning: false
              }
            : null
        };
        store.save("family-feud", snapshot);
      } catch (_err) {}
    }

    _clearPersistedSession() {
      const store = window.TaaleelahSessionPersistence;
      if (store && typeof store.clear === "function") {
        store.clear("family-feud");
      }
    }

    _applyPersistedSession(saved) {
      if (!saved || typeof saved !== "object") return false;
      if (!saved.phase || saved.phase === "setup" || saved.phase === "game_over") return false;
      this._stopFastMoneyTimer();
      this._clearStrikeTimer();
      this._clearDuplicateTimer();
      this._dismissIntro(true);
      this.entryTab = saved.entryTab || "local";
      if (saved.config && typeof saved.config === "object") {
        this.config = {
          ...this.config,
          ...saved.config,
          teamNames:
            Array.isArray(saved.config.teamNames) && saved.config.teamNames.length >= 2
              ? saved.config.teamNames.slice(0, 2)
              : this.config.teamNames
        };
      }
      this.phase = saved.phase;
      this.scores =
        Array.isArray(saved.scores) && saved.scores.length >= 2
          ? [Number(saved.scores[0]) || 0, Number(saved.scores[1]) || 0]
          : [0, 0];
      this.deck = Array.isArray(saved.deck) ? saved.deck : [];
      this.roundIndex = Math.max(0, Math.floor(Number(saved.roundIndex) || 0));
      this.round = saved.round && typeof saved.round === "object" ? saved.round : null;
      this.fastMoney = saved.fastMoney && typeof saved.fastMoney === "object" ? { ...saved.fastMoney, timerRunning: false } : null;
      this._prevRenderedScores = this.scores.slice();
      this._prevRenderedPot = this.round ? Number(this.round.pot) || 0 : 0;
      return true;
    }

    _updateMuteBtnUI() {
      const muteBtn = document.getElementById("btn-feud-mute-toggle");
      if (!muteBtn || !window.SeenJeemAudio) return;
      const muted = window.SeenJeemAudio.isMuted();
      muteBtn.textContent = muted ? "🔇 صامت" : "🔊 الصوت";
      muteBtn.setAttribute("aria-pressed", String(muted));
    }

    _updateBgmBtnUI() {
      const bgmBtn = document.getElementById("btn-feud-bgm-toggle");
      if (!bgmBtn || !window.SeenJeemAudio || typeof window.SeenJeemAudio.isFeudBgmMuted !== "function") return;
      const muted = window.SeenJeemAudio.isFeudBgmMuted();
      bgmBtn.textContent = muted ? "🎵 موسيقى: صامت" : "🎵 موسيقى: شغالة";
      bgmBtn.setAttribute("aria-pressed", String(muted));
    }

    isOpen() {
      return this.isOpenFlag;
    }

    open(options = null) {
      if (!this.modalEl) this.init();
      if (!this.modalEl) return;
      this.isOpenFlag = true;
      this.modalEl.classList.add("open");
      this.modalEl.classList.remove("stage16x9-modal-host", "is-zero-scroll-question-stage");
      this.modalEl.setAttribute("aria-hidden", "false");
      document.documentElement.classList.remove("game-lock");
      document.body.classList.remove("game-lock");
      document.body.classList.add("is-ff-open", "is-in-game");
      document.body.style.overflow = "";
      this._updateMuteBtnUI();
      this._updateBgmBtnUI();

      let resumed = false;
      if (options && options.resumeState) {
        resumed = this._applyPersistedSession(options.resumeState);
      }

      if (window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
        if (!window.SeenJeemFamilyFeudBank.areCrowdPacksLoaded()) {
          window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded().then(() => {
            if (this.isOpenFlag && this.phase === "setup") this._render();
          });
        }
      }

      if (!this._sheetsSynced && window.SeenJeemFamilyFeudBank) {
        this._sheetsSynced = true;
        Promise.allSettled([
          window.SeenJeemFamilyFeudBank.syncFromGoogleSheets(),
          window.SeenJeemFamilyFeudBank.syncFromFirebaseBank()
        ]).then(() => {
          if (this.isOpenFlag && this.phase === "setup") this._render();
        });
      }

      this._render();
      if (resumed) {
        this._toast("▶️ تمت متابعة لعبة «تحدي الجمهور» من حيث توقفت!", "success");
      }
    }

    async close() {
      this._clearPersistedSession();
      this._hideHostPeek();
      this._dismissIntro(true);
      this._clearMultBanner();
      this._cancelOdometers();
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudBgm === "function") {
        window.SeenJeemAudio.stopFeudBgm();
      }
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudAnnouncer === "function") {
        window.SeenJeemAudio.stopFeudAnnouncer();
      }
      this._clearStrikeTimer();
      this._clearDuplicateTimer();
      this._stopFastMoneyTimer();
      this.toggleFullDisplay(false);
      if (this.room.active) {
        await this.closeRoom();
      } else if (window.SeenJeemFamilyFeudSync) {
        window.SeenJeemFamilyFeudSync.disconnect();
      }
      this.isOpenFlag = false;
      this._lastRenderedPhase = null;
      if (this.modalEl) {
        this.modalEl.classList.remove("open", "stage16x9-modal-host", "is-zero-scroll-question-stage");
        this.modalEl.setAttribute("aria-hidden", "true");
      }
      document.body.classList.remove("is-ff-open");
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) {
        document.body.style.overflow = "";
        document.body.classList.remove("is-in-game");
      }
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
      if (window.TaaleelahHaptics) {
        const h = window.TaaleelahHaptics;
        if (method === "playFeudBuzzer" || method === "playStealAlert") {
          h.buzzer();
        } else if (method === "playFeudDing") {
          h.correct();
        } else if (method === "playFeudStrikeX" || method === "playFeudDuplicate" || method === "playTimeUp") {
          h.wrong();
        } else if (method === "playVictory") {
          h.special();
        } else if (method === "playTick" && args[0]) {
          h.tick();
        }
      }
      if (window.TaaleelahTvSync && typeof window.TaaleelahTvSync.isPaired === "function" && window.TaaleelahTvSync.isPaired()) {
        const sfxMap = {
          playFeudBuzzer: "buzzer",
          playFeudDing: "correct",
          playFeudStrikeX: "wrong",
          playFeudDuplicate: "wrong",
          playStealAlert: "buzzer",
          playReveal: "reveal",
          playTileOpen: "reveal",
          playTick: "tick",
          playApplause: "win",
          playVictory: "win"
        };
        if (sfxMap[method]) {
          window.TaaleelahTvSync.triggerSfx(sfxMap[method]);
        }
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

    _clearDuplicateTimer() {
      if (this._duplicateOverlayTimer) {
        clearTimeout(this._duplicateOverlayTimer);
        this._duplicateOverlayTimer = null;
      }
      this._showingDuplicateAlert = false;
    }

    _isDisplayOnlyMode() {
      return Boolean(this.room.active && this.config.hostMode);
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

    _getQrSvg(url, label = "QR", size = 158) {
      if (!url || !window.SeenJeemQR) return "";
      const key = `${url}|${size}`;
      if (!this._qrCache.has(key)) {
        this._qrCache.set(
          key,
          window.SeenJeemQR.toSVG(url, {
            size,
            margin: 3,
            ariaLabel: label
          })
        );
      }
      return this._qrCache.get(key);
    }

    _getFastMoneyDuration(subPhase = null) {
      const sp = subPhase || (this.fastMoney && this.fastMoney.subPhase) || "p1";
      return sp === "p2" ? FAST_MONEY_P2_SECONDS : FAST_MONEY_P1_SECONDS;
    }

    _matchFastMoneyAnswerIdx(answers, rawInput) {
      if (!Array.isArray(answers) || answers.length === 0) return -1;
      const typed = String(rawInput || "").trim();
      if (!typed) return -1;
      const bank = window.SeenJeemFamilyFeudBank;
      if (bank && typeof bank.matchAnswer === "function") {
        return bank.matchAnswer(answers, typed);
      }
      const qNorm = normalizeAr(typed);
      if (!qNorm) return -1;
      return answers.findIndex((a) => {
        const pool = [a.text, ...(Array.isArray(a.aliases) ? a.aliases : [])];
        return pool.some((c) => {
          const cn = normalizeAr(c);
          return cn && (cn === qNorm || (qNorm.length >= 3 && (cn.includes(qNorm) || qNorm.includes(cn))));
        });
      });
    }

    /* =========================================================
       بناء الحالة العامة (غير المسربة) + الحالة الخاصة بالمقدم
       ========================================================= */
    _buildPublicFastMoneyState() {
      const fm = this.fastMoney;
      if (!fm) return null;
      const hideP1 = fm.subPhase === "p2";
      const isReveal = fm.subPhase === "reveal";

      const p1Public = fm.p1Answers.map((a, idx) => {
        const revealed = isReveal && idx < fm.revealStep;
        return {
          text: isReveal ? (revealed ? a.text : null) : hideP1 ? null : a.text || null,
          points: revealed ? a.points : null,
          filled: Boolean(a.text),
          revealed: Boolean(revealed)
        };
      });

      const p2Public = fm.p2Answers.map((a, idx) => {
        const revealed = isReveal && idx + 5 < fm.revealStep;
        return {
          text: isReveal ? (revealed ? a.text : null) : fm.subPhase === "p2" ? a.text || null : null,
          points: revealed ? a.points : null,
          filled: Boolean(a.text),
          revealed: Boolean(revealed)
        };
      });

      let visibleTotal = 0;
      if (isReveal) {
        p1Public.forEach((a) => {
          if (a.revealed && Number.isFinite(a.points)) visibleTotal += Number(a.points);
        });
        p2Public.forEach((a) => {
          if (a.revealed && Number.isFinite(a.points)) visibleTotal += Number(a.points);
        });
      }

      return {
        teamIdx: fm.teamIdx,
        teamName: this.config.teamNames[fm.teamIdx] || "الفريق الفائز",
        subPhase: fm.subPhase, // "p1" | "p2" | "reveal"
        timeLeft: fm.timeLeft,
        durationSeconds: this._getFastMoneyDuration(fm.subPhase),
        timerRunning: fm.timerRunning,
        activeQIdx: fm.activeQIdx,
        revealStep: fm.revealStep,
        target: FAST_MONEY_TARGET,
        visibleTotal,
        wonGrandPrize: isReveal && fm.revealStep >= 10 && visibleTotal >= FAST_MONEY_TARGET,
        duplicateFlash: Boolean(this._showingDuplicateAlert),
        questions: fm.questions.map((q) => ({ id: q.id, question: q.question })),
        p1Answers: p1Public,
        p2Answers: p2Public
      };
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
        hostMode: Boolean(this.config.hostMode),
        packId: this.config.packId,
        buzzOpen: this.phase === "faceoff" && !(r && r.buzzWinner),
        buzzOpenedAt: r ? r.buzzOpenedAt : 0,
        teamNames: this.config.teamNames.slice(),
        scores: this.scores.slice(),
        totalRounds: this.config.totalRounds,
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
        faceOff: r
          ? {
              firstTeamIdx: r.faceOff.firstTeamIdx,
              firstPoints: r.faceOff.firstPoints,
              secondTeamIdx: r.faceOff.secondTeamIdx,
              secondPoints: r.faceOff.secondPoints,
              winnerTeamIdx: r.faceOff.winnerTeamIdx,
              awaitingCounter: r.faceOff.awaitingCounter
            }
          : null,
        answers: answersSanitized,
        fastMoney: this._buildPublicFastMoneyState(),
        updatedAt: Date.now()
      };
    }

    _buildHostPrivate() {
      const r = this.round;
      const fm = this.fastMoney;
      return {
        phase: this.phase,
        roundKey: r ? r.roundKey : "",
        questionId: r ? r.id : "",
        question: r ? r.question : "",
        allAnswers:
          r && Array.isArray(r.answers)
            ? r.answers.map((ans, idx) => ({
                idx,
                rank: idx + 1,
                text: ans.text,
                points: ans.points,
                aliases: Array.isArray(ans.aliases) ? ans.aliases.slice() : [],
                revealed: Boolean(ans.revealed)
              }))
            : [],
        fastMoneyPrivate: fm
          ? {
              subPhase: fm.subPhase,
              activeQIdx: fm.activeQIdx,
              timeLeft: fm.timeLeft,
              durationSeconds: this._getFastMoneyDuration(fm.subPhase),
              timerRunning: fm.timerRunning,
              revealStep: fm.revealStep,
              questions: fm.questions,
              p1Answers: fm.p1Answers,
              p2Answers: fm.p2Answers
            }
          : null,
        updatedAt: Date.now()
      };
    }

    _syncPublicState() {
      const pub = this._buildPublicState();
      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        window.SeenJeemFamilyFeudSync.publishPublicState(pub);
        if (typeof window.SeenJeemFamilyFeudSync.publishHostPrivate === "function") {
          window.SeenJeemFamilyFeudSync.publishHostPrivate(this._buildHostPrivate());
        }
      }
      if (window.TaaleelahTvSync && typeof window.TaaleelahTvSync.isPaired === "function" && window.TaaleelahTvSync.isPaired()) {
        const phase = String(this.phase || "setup");
        let tvScreen = "lobby";
        if (phase === "faceoff" || phase === "play_or_pass") tvScreen = "faceoff";
        else if (phase === "board" || phase === "steal" || phase === "round_end") tvScreen = "board";
        else if (phase === "fast_money") tvScreen = "fast-money";
        else if (phase === "game_over") tvScreen = "winner";
        window.TaaleelahTvSync.publishDisplayState({
          gameId: "audience-challenge",
          screen: tvScreen,
          status: tvScreen === "lobby" ? "paired" : "playing",
          payload: pub
        });
      }
    }

    /* =========================================================
       إدارة غرفة Firebase (/feudRooms/{roomCode}) + استقبال أوامر هاتف المقدم
       ========================================================= */
    async createRoom() {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync) return;
      if (!sync.isConfigured()) {
        this.room.feedbackKind = "warning";
        this.room.feedback = "⚠️ خدمة غرف اللعب غير مفعّلة حالياً — يمكنك استخدام «وضع الجهاز الواحد».";
        this._render();
        return;
      }

      this.config.hostMode = true;
      this.room.feedbackKind = "info";
      this.room.feedback = "⏳ جاري إنشاء الغرفة وتوليد رمزي QR (للاعبين وللمقدم)...";
      this._render();

      try {
        const info = await sync.createRoom({
          hostMode: this.config.hostMode,
          initialPublicState: this._buildPublicState(),
          initialHostPrivate: this._buildHostPrivate(),
          onPlayers: (map) => {
            this.room.playersMap = map && typeof map === "object" ? map : {};
            if (this.phase === "setup") this._render();
          },
          onBuzzerWinner: (winnerData) => {
            this._handleIncomingBuzz(winnerData);
          },
          onHostCommand: (cmd) => {
            this._handleRemoteHostCommand(cmd);
          },
          onConnectionState: (isConn) => {
            this.room.connected = isConn;
            if (this.phase === "setup") this._render();
          }
        });

        this.room.active = true;
        this.room.connected = true;
        this.room.roomCode = info.roomCode;
        this.room.hostToken = info.hostToken;
        this.room.hostPin = info.hostPin;
        this.room.playerUrl = info.playerUrl;
        this.room.hostUrl = info.hostUrl;
        this.room.playersMap = {};
        this.room.feedbackKind = "success";
        this.room.feedback = `✅ الغرفة ${info.roomCode} جاهزة — رمز حماية المقدم (PIN): ${info.hostPin}`;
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
      this.room.hostToken = "";
      this.room.hostPin = "";
      this.room.playerUrl = "";
      this.room.hostUrl = "";
      this.room.playersMap = {};
      this.room.feedback = "";
      this._qrCache.clear();
      this._stopFastMoneyTimer();
      if (this.phase !== "setup") {
        this.phase = "setup";
        this.round = null;
        this.fastMoney = null;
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

    _handleRemoteHostCommand(cmd) {
      if (!cmd || typeof cmd !== "object") return;
      const type = String(cmd.type || "");
      const p = cmd.payload && typeof cmd.payload === "object" ? cmd.payload : {};

      switch (type) {
        case "START_MATCH":
          this.startMatch();
          break;
        case "REVEAL_ANSWER":
          this.revealAnswer(Number(p.idx));
          break;
        case "FACEOFF_PICK_ANSWER":
          this.recordFaceOffAnswer(Number(p.teamIdx), Number(p.idx));
          break;
        case "FACEOFF_MISS":
          this.recordFaceOffMiss(Number(p.teamIdx));
          break;
        case "PLAY_OR_PASS":
          this.choosePlayOrPass(p.action === "pass" ? "pass" : "play");
          break;
        case "BEGIN_BOARD_TEAM":
          this.beginBoardPlay(Number(p.teamIdx));
          break;
        case "REOPEN_BUZZ":
          this.reopenBuzz();
          break;
        case "TRIGGER_STRIKE":
          this.triggerStrike();
          break;
        case "ACTIVATE_STEAL":
          this.activateStealMode();
          break;
        case "AWARD_POT":
          this.awardRoundPot(Number(p.teamIdx));
          break;
        case "REVEAL_ALL":
          this.revealAllRemainingAnswers();
          break;
        case "NEXT_ROUND":
          this.nextRound();
          break;
        case "START_FAST_MONEY":
          this.startFastMoney();
          break;
        case "FM_START_TIMER":
          this.startFastMoneyTimer();
          break;
        case "FM_PAUSE_TIMER":
          this.pauseFastMoneyTimer();
          break;
        case "FM_RESET_TIMER":
          this.resetFastMoneyTimer();
          break;
        case "FM_SET_ACTIVE_Q":
          this.setFastMoneyActiveQ(Number(p.qIdx));
          break;
        case "FM_PASS_QUESTION":
          this.passFastMoneyQuestion();
          break;
        case "FM_SET_ANSWER":
          this.setFastMoneyAnswer(Number(p.playerIdx), Number(p.qIdx), String(p.text || ""), Number(p.points) || 0);
          break;
        case "FM_DUPLICATE":
          this.triggerFastMoneyDuplicate();
          break;
        case "FM_SWITCH_P2":
          this.switchFastMoneyToPlayer2();
          break;
        case "FM_START_REVEAL":
          this.startFastMoneyReveal();
          break;
        case "FM_REVEAL_NEXT":
          this.revealNextFastMoneyStep();
          break;
        case "FM_REVEAL_ALL":
          this.revealAllFastMoney();
          break;
        case "FINISH_GAME":
          this._finishMatch();
          break;
        case "PLAY_SFX": {
          const map = {
            buzzer: "playFeudBuzzer",
            ding: "playFeudDing",
            strike: "playFeudStrikeX",
            duplicate: "playFeudDuplicate",
            applause: "playApplause"
          };
          if (map[p.sfx]) this._playSfx(map[p.sfx]);
          break;
        }
        default:
          break;
      }
    }

    /* =========================================================
       الجرس: لوحة المفاتيح (A / L) + هواتف اللاعبين بالميلي ثانية
       ========================================================= */
    _handleKeyboardBuzzer(e) {
      if (!this.isOpenFlag || this.phase !== "faceoff" || !this.round) return;
      if (this.round.buzzWinner) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (e.target && e.target.isContentEditable)) {
        return;
      }

      let teamIdx = null;
      if (e.code === "KeyA" || e.key === "a" || e.key === "A" || e.key === "ش") {
        teamIdx = 0;
      } else if (e.code === "KeyL" || e.key === "l" || e.key === "L" || e.key === "م") {
        teamIdx = 1;
      }
      if (teamIdx === null) return;
      e.preventDefault();

      const now = Date.now();
      const reactionMs = this.round.buzzOpenedAt ? Math.max(0, now - this.round.buzzOpenedAt) : 0;
      this._applyBuzzWinner({
        uid: `kb-team-${teamIdx}`,
        name: `${this.config.teamNames[teamIdx]} (مفتاح ${teamIdx === 0 ? "A" : "L"})`,
        team: teamIdx,
        teamIdx,
        ts: now,
        reactionMs,
        source: "keyboard"
      });
    }

    _handleIncomingBuzz(winnerData) {
      if (this.phase !== "faceoff" || !this.round || !winnerData) return;
      if (!winnerData.uid || !winnerData.name) return;
      if (winnerData.roundKey && winnerData.roundKey !== this.round.roundKey) return;
      if (Number(winnerData.ts) && Number(winnerData.ts) === this._lastHandledBuzzTs) return;

      const ts = Number(winnerData.ts) || Date.now();
      const reactionMs =
        Number.isFinite(Number(winnerData.reactionMs)) && Number(winnerData.reactionMs) >= 0
          ? Number(winnerData.reactionMs)
          : this.round.buzzOpenedAt && ts >= this.round.buzzOpenedAt
            ? ts - this.round.buzzOpenedAt
            : null;
      const rawTeam = winnerData.teamIdx !== undefined ? winnerData.teamIdx : winnerData.team;
      const teamIdx = Number(rawTeam) === 1 ? 1 : 0;

      this._applyBuzzWinner({
        uid: winnerData.uid,
        name: String(winnerData.name),
        team: teamIdx,
        teamIdx,
        ts,
        reactionMs,
        source: "mobile"
      });
    }

    _applyBuzzWinner(info) {
      if (!this.round || this.round.buzzWinner) return;
      this._lastHandledBuzzTs = info.ts || Date.now();
      this.round.buzzWinner = {
        uid: info.uid,
        name: info.name,
        team: info.teamIdx,
        teamIdx: info.teamIdx,
        teamName: this.config.teamNames[info.teamIdx] || (info.teamIdx === 0 ? "الفريق الأول" : "الفريق الثاني"),
        ts: this._lastHandledBuzzTs,
        reactionMs: info.reactionMs,
        source: info.source || "mobile"
      };
      this.round.faceOff.firstTeamIdx = info.teamIdx;
      this.round.faceOff.secondTeamIdx = info.teamIdx === 0 ? 1 : 0;
      this._playSfx("playFeudBuzzer");
      this._syncPublicState();
      this._render();
    }

    /* =========================================================
       منطق الجولات: Face-Off -> Play/Pass -> Board -> Steal -> Fast Money
       ========================================================= */
    async startMatch() {
      const bank = window.SeenJeemFamilyFeudBank;
      if (!bank) return;
      if (typeof bank.ensureCrowdPacksLoaded === "function" && typeof bank.areCrowdPacksLoaded === "function" && !bank.areCrowdPacksLoaded()) {
        await bank.ensureCrowdPacksLoaded();
      }

      const t1 = (this.config.teamNames[0] || "").trim() || "الفريق الأول";
      const t2 = (this.config.teamNames[1] || "").trim() || "الفريق الثاني";
      this.config.teamNames = [t1, t2];

      const deck = bank.drawQuestionsForMatch(this.config.totalRounds, this.config.packId);
      if (!deck || deck.length === 0) {
        this._toast("لا توجد أسئلة متوفرة في هذه الحزمة حالياً!", "warning");
        return;
      }

      if (window.AdInterstitialModal) {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "تحدي الجمهور" });
        if (!proceed) return;
      }

      this._stopFastMoneyTimer();
      this._hideHostPeek();
      this.fastMoney = null;
      this._fmShowHostOptions = false;
      if (!this.room.active) {
        this.showSmartMatcher = true;
      }
      this.deck = deck;
      this.scores = [0, 0];
      this._prevRenderedPot = 0;
      this._prevRenderedScores = [0, 0];
      this._lastScorePop = null;
      this.roundIndex = 0;
      this._matchRecorded = false;
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.startFeudBgm === "function") {
        window.SeenJeemAudio.startFeudBgm();
        this._updateBgmBtnUI();
      }
      if (typeof window.trackEvent === "function") {
        window.trackEvent("game_start", {
          game_name: "تحدي الجمهور",
          players_count: Array.isArray(this.config.teamNames) ? this.config.teamNames.length : 2
        });
      }
      this._startIntroOverlay();
      await this._loadRound(0);
    }

    _playAnnouncer(key) {
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playFeudAnnouncer === "function") {
        window.SeenJeemAudio.playFeudAnnouncer(key);
      }
    }

    _startIntroOverlay() {
      this._dismissIntro(true);
      this._introActive = true;
      this._pendingFaceoffAnnouncer = false;
      this._playAnnouncer("intro");
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dur = reduced ? 1200 : 2800;
      if (typeof document !== "undefined" && document.body) {
        const ov = document.createElement("div");
        ov.id = "ff-intro-overlay";
        ov.className = "ff-intro-overlay";
        ov.setAttribute("role", "dialog");
        ov.setAttribute("aria-label", "افتتاحية تحدي الجمهور");
        ov.innerHTML = `
          <div class="ff-intro-bg-layer" aria-hidden="true"></div>
          <div class="ff-intro-vignette" aria-hidden="true"></div>
          <div class="ff-intro-content">
            <div class="ff-intro-eyebrow">✨ استوديو تعليلة المباشر ✨</div>
            <h2 class="ff-intro-logo"><span class="ff-foil-text">تحدي الجمهور</span></h2>
            <p class="ff-intro-sub">سألنا 100 شخص... هل أنتم جاهزون للتحدي؟</p>
            <div class="ff-intro-progress-track" aria-hidden="true">
              <div class="ff-intro-progress-bar"></div>
            </div>
            <button type="button" id="ff-btn-skip-intro" class="btn btn-secondary btn-sm ff-intro-skip-btn">تخطي ⏭️</button>
          </div>
        `;
        document.body.appendChild(ov);
        const skipBtn = ov.querySelector("#ff-btn-skip-intro");
        if (skipBtn) {
          skipBtn.addEventListener("click", () => this._dismissIntro(false));
        }
      }
      this._introTimer = setTimeout(() => {
        this._dismissIntro(false);
      }, dur);
    }

    _dismissIntro(immediate = false) {
      if (this._introTimer) {
        clearTimeout(this._introTimer);
        this._introTimer = null;
      }
      this._introActive = false;
      const shouldPlayFaceoff = !immediate && Boolean(this._pendingFaceoffAnnouncer);
      this._pendingFaceoffAnnouncer = false;
      const ov = document.getElementById("ff-intro-overlay");
      if (ov) {
        if (immediate) {
          ov.remove();
        } else {
          ov.classList.add("is-fading-out");
          setTimeout(() => {
            const el = document.getElementById("ff-intro-overlay");
            if (el) el.remove();
          }, 360);
        }
      }
      if (shouldPlayFaceoff && this.phase === "faceoff" && this.round && this.round.multiplier === 1 && !this.round.buzzWinner) {
        this._playAnnouncer("faceoff");
      }
    }

    _clearMultBanner() {
      if (this._multBannerTimer) {
        clearTimeout(this._multBannerTimer);
        this._multBannerTimer = null;
      }
      this._multBanner = null;
    }

    _triggerMultBanner(multiplier) {
      this._clearMultBanner();
      if (multiplier < 2) return;
      const diff = Math.abs((Number(this.scores[0]) || 0) - (Number(this.scores[1]) || 0));
      const isComeback = multiplier === 3 && diff >= 100;
      this._multBanner = {
        multiplier,
        title: multiplier === 3 ? "🔥 جولة الثلاثة أضعاف ×3!" : "⚡ جولة النقاط المضاعفة ×2!",
        subtitle: isComeback
          ? `🔥 فرصة الريمونتادا! الفارق ${diff} نقطة — كل شيء ممكن الآن!`
          : multiplier === 3
            ? "كل إجابة صحيحة تُضرب في 3!"
            : "كل إجابة صحيحة تُضرب في 2!",
        isComeback
      };
      this._multBannerTimer = setTimeout(() => {
        this._multBanner = null;
        this._multBannerTimer = null;
        const el = document.getElementById("ff-mult-slam-overlay");
        if (el) {
          el.classList.add("is-fading-out");
          setTimeout(() => {
            if (el.parentNode) el.remove();
          }, 260);
        }
      }, 1500);
    }

    _cancelOdometers() {
      if (!Array.isArray(this._odometerRafs)) return;
      this._odometerRafs.forEach((id) => {
        try { cancelAnimationFrame(id); } catch (_e) {}
      });
      this._odometerRafs = [];
    }

    _animateOdometer(el, fromVal, toVal, durationMs = 450) {
      if (!el) return;
      const from = Number(fromVal) || 0;
      const to = Number(toVal) || 0;
      if (from === to || typeof requestAnimationFrame !== "function") {
        el.textContent = String(to);
        return;
      }
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        el.textContent = String(to);
        return;
      }
      const startedAt = performance.now();
      el.classList.add("is-rolling");
      const tick = (now) => {
        const t = Math.min(1, (now - startedAt) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = Math.round(from + (to - from) * eased);
        el.textContent = String(cur);
        if (t < 1) {
          const id = requestAnimationFrame(tick);
          this._odometerRafs.push(id);
        } else {
          el.textContent = String(to);
          el.classList.remove("is-rolling");
        }
      };
      const id = requestAnimationFrame(tick);
      this._odometerRafs.push(id);
    }

    _runScoreOdometers() {
      this._cancelOdometers();
      const targetPot = this.round ? Number(this.round.roundPot) || 0 : 0;
      const targetS0 = Number(this.scores[0]) || 0;
      const targetS1 = Number(this.scores[1]) || 0;

      const potEl = document.getElementById("ff-pot-value-num");
      const s0El = document.getElementById("ff-team-score-0");
      const s1El = document.getElementById("ff-team-score-1");

      if (potEl && targetPot > this._prevRenderedPot) {
        this._animateOdometer(potEl, this._prevRenderedPot, targetPot, 450);
      }
      if (s0El && targetS0 > this._prevRenderedScores[0]) {
        this._animateOdometer(s0El, this._prevRenderedScores[0], targetS0, 450);
      }
      if (s1El && targetS1 > this._prevRenderedScores[1]) {
        this._animateOdometer(s1El, this._prevRenderedScores[1], targetS1, 450);
      }

      this._prevRenderedPot = targetPot;
      this._prevRenderedScores = [targetS0, targetS1];
    }

    _renderStudioOverlaysHtml() {
      const mb = this._multBanner;
      if (!mb) return "";
      return `
        <div id="ff-mult-slam-overlay" class="ff-mult-slam-overlay${mb.isComeback ? " is-comeback" : ""}" aria-live="assertive">
          <div class="ff-mult-slam-card">
            <div class="ff-mult-slam-title">${escapeHtml(mb.title)}</div>
            <div class="ff-mult-slam-sub">${escapeHtml(mb.subtitle)}</div>
          </div>
        </div>
      `;
    }

    _bindIntroEvents() {
      const skipBtn = document.getElementById("ff-btn-skip-intro");
      if (skipBtn) {
        skipBtn.addEventListener("click", () => this._dismissIntro(false));
      }
    }

    async _loadRound(idx) {
      const q = this.deck[idx];
      if (!q) {
        this._handleAfterMainRounds();
        return;
      }

      if (window.SeenJeemFamilyFeudBank) {
        window.SeenJeemFamilyFeudBank.markQuestionPlayed(q.id);
      }

      const multiplier = getRoundMultiplier(idx);
      const roundKey = `r${idx + 1}_${Date.now().toString(36)}`;

      this.roundIndex = idx;
      this._lastHandledBuzzTs = 0;
      this._matcherFeedback = null;
      this._lastMatchedIdx = -1;
      this._lastScorePop = null;
      this._prevRenderedPot = 0;
      this._clearStrikeTimer();

      this.round = {
        id: q.id,
        pack: q.pack || "daily_life",
        roundKey,
        question: q.question,
        answers: q.answers.map((a) => ({
          text: a.text,
          points: Number(a.points) || 0,
          aliases: Array.isArray(a.aliases) ? a.aliases.slice() : [],
          revealed: false
        })),
        multiplier,
        roundPot: 0,
        activeTeamIdx: null,
        stealTeamIdx: null,
        strikes: 0,
        awardedToTeam: null,
        buzzWinner: null,
        buzzOpenedAt: Date.now(),
        faceOff: {
          firstTeamIdx: null,
          firstPoints: null, // null = لم يُجب بعد، 0 = أخطأ، >0 = نقاط الإجابة
          secondTeamIdx: null,
          secondPoints: null,
          winnerTeamIdx: null,
          awaitingCounter: false
        }
      };

      this.phase = "faceoff";
      if (multiplier >= 2) {
        this._playSfx("playDoubleArm", true);
        this._triggerMultBanner(multiplier);
        this._playAnnouncer(multiplier >= 3 ? "triple" : "double");
      } else {
        this._playSfx("playReveal");
        if (this._introActive) {
          this._pendingFaceoffAnnouncer = true;
        } else {
          this._playAnnouncer("faceoff");
        }
      }

      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        await window.SeenJeemFamilyFeudSync.clearBuzzerWinner();
      }

      this._syncPublicState();
      this._render();
    }

    async reopenBuzz() {
      if (!this.round || (this.phase !== "faceoff" && this.phase !== "play_or_pass")) return;
      this.phase = "faceoff";
      this.round.roundKey = `r${this.roundIndex + 1}_${Date.now().toString(36)}`;
      this.round.buzzWinner = null;
      this.round.buzzOpenedAt = Date.now();
      this.round.faceOff = {
        firstTeamIdx: null,
        firstPoints: null,
        secondTeamIdx: null,
        secondPoints: null,
        winnerTeamIdx: null,
        awaitingCounter: false
      };
      this._lastHandledBuzzTs = 0;
      if (this.room.active && window.SeenJeemFamilyFeudSync) {
        await window.SeenJeemFamilyFeudSync.clearBuzzerWinner();
      }
      this._playSfx("playTileOpen");
      this._syncPublicState();
      this._render();
    }

    /**
     * تسجيل إجابة صحيحة خلال المواجهة (Face-Off) لتحديد صاحب أعلى إجابة ثم إظهار Play / Pass
     */
    recordFaceOffAnswer(teamIdx, answerIdx) {
      if (!this.round || this.phase !== "faceoff") return;
      const ans = this.round.answers[answerIdx];
      if (!ans || ans.revealed) return;

      const tIdx = Number(teamIdx) === 1 ? 1 : 0;
      const fo = this.round.faceOff;

      ans.revealed = true;
      const addedPts = ans.points * this.round.multiplier;
      this.round.roundPot += addedPts;
      this._lastScorePop = { idx: answerIdx, points: addedPts, ts: Date.now() };
      this._playSfx("playFeudDing");

      if (fo.firstPoints === null) {
        fo.firstTeamIdx = tIdx;
        fo.secondTeamIdx = tIdx === 0 ? 1 : 0;
        fo.firstPoints = ans.points;

        // إذا كانت الإجابة رقم 1 (الأعلى نقاطاً في اللوحة)، يفوز بالمواجهة فوراً ويظهر خيار Play / Pass
        if (answerIdx === 0) {
          fo.winnerTeamIdx = tIdx;
          fo.awaitingCounter = false;
          this.phase = "play_or_pass";
          this._toast(`🔥 إجابة رقم #1! «${this.config.teamNames[tIdx]}» يختار: اللعب أم التمرير!`, "success");
        } else {
          fo.awaitingCounter = true;
          this._toast(`✨ دور «${this.config.teamNames[fo.secondTeamIdx]}» لإعطاء إجابة أعلى!`, "info");
        }
      } else {
        fo.secondTeamIdx = tIdx;
        fo.secondPoints = ans.points;
        fo.awaitingCounter = false;
        const winnerIdx = fo.secondPoints > fo.firstPoints ? fo.secondTeamIdx : fo.firstTeamIdx;
        fo.winnerTeamIdx = winnerIdx;
        this.phase = "play_or_pass";
        this._toast(`🏆 «${this.config.teamNames[winnerIdx]}» فاز بالمواجهة! اختر: العب أم مرّر للخصم.`, "success");
      }

      this._syncPublicState();
      this._render();
    }

    recordFaceOffMiss(teamIdx) {
      if (!this.round || this.phase !== "faceoff") return;
      const tIdx = Number(teamIdx) === 1 ? 1 : 0;
      const fo = this.round.faceOff;

      this._showBigStrikeFeedback(1);
      this._playSfx("playFeudStrikeX");

      if (fo.firstPoints === null) {
        fo.firstTeamIdx = tIdx;
        fo.secondTeamIdx = tIdx === 0 ? 1 : 0;
        fo.firstPoints = 0;
        fo.awaitingCounter = true;
        this._toast(`❌ ليست على اللوحة! الفرصة الآن لـ «${this.config.teamNames[fo.secondTeamIdx]}».`, "warning");
      } else {
        fo.secondTeamIdx = tIdx;
        fo.secondPoints = 0;
        fo.awaitingCounter = false;
        if (fo.firstPoints > 0) {
          fo.winnerTeamIdx = fo.firstTeamIdx;
          this.phase = "play_or_pass";
          this._toast(`🏆 «${this.config.teamNames[fo.firstTeamIdx]}» فاز بالمواجهة!`, "success");
        } else {
          // كلا الفريقين أخطآ -> إعادة فتح الجرس والمواجهة تلقائياً دون تعليق
          fo.firstPoints = null;
          fo.secondPoints = null;
          fo.firstTeamIdx = null;
          fo.secondTeamIdx = null;
          fo.winnerTeamIdx = null;
          fo.awaitingCounter = false;
          this.round.buzzWinner = null;
          this.round.roundKey = `r${this.roundIndex + 1}_${Date.now().toString(36)}`;
          this.round.buzzOpenedAt = Date.now();
          this._lastHandledBuzzTs = 0;
          if (this.room.active && window.SeenJeemFamilyFeudSync) {
            Promise.resolve(window.SeenJeemFamilyFeudSync.clearBuzzerWinner()).catch(() => {});
          }
          this._toast("❌ أخطأ الفريقان! تمت إعادة فتح الجرس تلقائياً لمحاولة جديدة.", "warning");
        }
      }

      this._syncPublicState();
      this._render();
    }

    choosePlayOrPass(action) {
      if (!this.round || this.phase !== "play_or_pass") return;
      const winnerIdx = this.round.faceOff.winnerTeamIdx !== null ? this.round.faceOff.winnerTeamIdx : 0;
      const playingTeam = action === "pass" ? (winnerIdx === 0 ? 1 : 0) : winnerIdx;
      const verb = action === "pass" ? "مرّر الجولة إلى" : "قرّر لعب الجولة";
      this._toast(
        action === "pass"
          ? `🔄 «${this.config.teamNames[winnerIdx]}» ${verb} «${this.config.teamNames[playingTeam]}»!`
          : `🎯 «${this.config.teamNames[playingTeam]}» ${verb}!`,
        "success"
      );
      this.beginBoardPlay(playingTeam);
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
      if (!this.round) return;
      if (this.phase === "faceoff") {
        const fo = this.round.faceOff;
        if (!this.round.buzzWinner && fo.firstTeamIdx === null) {
          this._toast("🔔 اضغط جرس أحد الفريقين أو اختر الفريق البادئ أولاً", "warning");
          return;
        }
        const activeFaceTeam = fo.awaitingCounter
          ? fo.secondTeamIdx !== null
            ? fo.secondTeamIdx
            : fo.firstTeamIdx === 0
              ? 1
              : 0
          : this.round.buzzWinner
            ? this.round.buzzWinner.teamIdx
            : fo.firstTeamIdx;
        this.recordFaceOffAnswer(activeFaceTeam, answerIdx);
        return;
      }

      if (this.phase !== "board" && this.phase !== "steal" && this.phase !== "round_end") return;
      const ans = this.round.answers[answerIdx];
      if (!ans || ans.revealed) return;

      ans.revealed = true;
      if (this.round.awardedToTeam === null && this.phase !== "round_end") {
        const addedPts = ans.points * this.round.multiplier;
        this.round.roundPot += addedPts;
        this._lastScorePop = { idx: answerIdx, points: addedPts, ts: Date.now() };
        this._playSfx("playFeudDing");

        // في حالة السرقة: إجابة واحدة صحيحة تسرق كامل نقاط اللوحة فوراً!
        if (this.phase === "steal" && this.round.stealTeamIdx !== null) {
          const stealer = this.round.stealTeamIdx;
          this.scores[stealer] += this.round.roundPot;
          this.round.awardedToTeam = stealer;
          this.phase = "round_end";
          this._playSfx("playApplause");
          this._toast(`⚡ سرقة ناجحة! «${this.config.teamNames[stealer]}» سرق ${this.round.roundPot} نقطة!`, "success");
        } else if (this.phase === "board") {
          const allRevealed = this.round.answers.every((a) => a.revealed);
          if (allRevealed && this.round.activeTeamIdx !== null) {
            const owner = this.round.activeTeamIdx;
            this.scores[owner] += this.round.roundPot;
            this.round.awardedToTeam = owner;
            this.phase = "round_end";
            this._playSfx("playApplause");
            this._toast(`🎉 اكتساح كامل للوحة! +${this.round.roundPot} نقطة لـ «${this.config.teamNames[owner]}»!`, "success");
          }
        }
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

    activateStealMode() {
      if (!this.round || this.phase !== "board") return;
      this.round.strikes = 3;
      this.phase = "steal";
      this.round.stealTeamIdx = this.round.activeTeamIdx === 0 ? 1 : 0;
      this._playSfx("playStealAlert");
      this._playAnnouncer("steal");
      this._toast(`⚡ تم تفعيل السرقة لصالح «${this.config.teamNames[this.round.stealTeamIdx]}»!`, "warning");
      this._syncPublicState();
      this._render();
    }

    triggerStrike() {
      if (!this.round) return;

      if (this.phase === "faceoff") {
        const fo = this.round.faceOff;
        const tIdx = fo.awaitingCounter
          ? fo.secondTeamIdx !== null
            ? fo.secondTeamIdx
            : 1
          : this.round.buzzWinner
            ? this.round.buzzWinner.teamIdx
            : 0;
        this.recordFaceOffMiss(tIdx);
        return;
      }

      if (this.phase !== "board" && this.phase !== "steal") return;

      if (this.phase === "steal") {
        // فشل السرقة -> النقاط تذهب للفريق الأصلي وتُكشف باقي الإجابات تلقائياً
        this._showBigStrikeFeedback(1);
        this._playSfx("playFeudStrikeX");
        const originalTeam = this.round.activeTeamIdx !== null ? this.round.activeTeamIdx : 0;
        if (this.round.awardedToTeam === null) {
          this.scores[originalTeam] += this.round.roundPot;
          this.round.awardedToTeam = originalTeam;
        }
        this.round.answers.forEach((a) => {
          a.revealed = true;
        });
        this.phase = "round_end";
        this._toast(
          `❌ فشلت السرقة! ذهبت ${this.round.roundPot} نقطة إلى «${this.config.teamNames[originalTeam]}» وتم كشف باقي اللوحة.`,
          "info"
        );
        this._syncPublicState();
        this._render();
        return;
      }

      const nextStrikes = Math.min(3, this.round.strikes + 1);
      this.round.strikes = nextStrikes;
      this._showBigStrikeFeedback(nextStrikes);
      this._playSfx("playFeudStrikeX");

      if (nextStrikes >= 3) {
        this.phase = "steal";
        this.round.stealTeamIdx = this.round.activeTeamIdx === 0 ? 1 : 0;
        setTimeout(() => {
          this._playSfx("playStealAlert");
          this._playAnnouncer("steal");
        }, 450);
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
      }, 1150);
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
        this._handleAfterMainRounds();
        return;
      }
      await this._loadRound(this.roundIndex + 1);
    }

    _handleAfterMainRounds() {
      if (this.config.enableFastMoney) {
        this.startFastMoney();
      } else {
        this._finishMatch();
      }
    }

    /* =========================================================
       الجولة السريعة النهائية (Fast Money — 200 نقطة)
       ========================================================= */
    startFastMoney() {
      const bank = window.SeenJeemFamilyFeudBank;
      const qs = bank && typeof bank.drawFastMoneyQuestions === "function" ? bank.drawFastMoneyQuestions(5) : [];
      if (qs.length < 5) {
        this._finishMatch();
        return;
      }
      qs.forEach((q) => bank && bank.markFastMoneyPlayed && bank.markFastMoneyPlayed(q.id));

      this._stopFastMoneyTimer();
      this._hideHostPeek();
      this._fmShowHostOptions = false;
      const winningTeamIdx = this.scores[0] >= this.scores[1] ? 0 : 1;

      this.fastMoney = {
        teamIdx: winningTeamIdx,
        subPhase: "p1", // "p1" | "p2" | "reveal"
        timeLeft: FAST_MONEY_P1_SECONDS,
        timerRunning: false,
        activeQIdx: 0,
        revealStep: 0, // 0..10
        questions: qs,
        p1Answers: qs.map(() => ({ text: "", points: 0 })),
        p2Answers: qs.map(() => ({ text: "", points: 0 }))
      };

      this.phase = "fast_money";
      this._playSfx("playDoubleArm", true);
      this._playAnnouncer("fast_money");
      this._toast(`⚡ أهلاً بكم في الجولة السريعة (Fast Money) — الهدف ${FAST_MONEY_TARGET} نقطة!`, "success");
      this._syncPublicState();
      this._render();
    }

    _stopFastMoneyTimer() {
      if (this._fmTimerInterval) {
        clearInterval(this._fmTimerInterval);
        this._fmTimerInterval = null;
      }
      if (this.fastMoney) this.fastMoney.timerRunning = false;
    }

    startFastMoneyTimer() {
      if (!this.fastMoney || this.fastMoney.subPhase === "reveal") return;
      if (this.fastMoney.timerRunning) return;
      const duration = this._getFastMoneyDuration(this.fastMoney.subPhase);
      if (this.fastMoney.timeLeft <= 0) this.fastMoney.timeLeft = duration;
      this.fastMoney.timerRunning = true;
      this._playSfx("playTileOpen");
      this._syncPublicState();
      this._render();

      this._fmTimerInterval = setInterval(() => {
        if (!this.fastMoney || !this.fastMoney.timerRunning) {
          this._stopFastMoneyTimer();
          return;
        }
        this.fastMoney.timeLeft = Math.max(0, this.fastMoney.timeLeft - 1);
        if (this.fastMoney.timeLeft > 0 && this.fastMoney.timeLeft <= 5) {
          this._playSfx("playFastMoneyTick", this.fastMoney.timeLeft);
        } else if (this.fastMoney.timeLeft === 0) {
          const curDur = this._getFastMoneyDuration(this.fastMoney.subPhase);
          this._stopFastMoneyTimer();
          this._playSfx("playTimeUp");
          this._toast(`⏰ انتهى وقت الـ ${curDur} ثانية!`, "warning");
        }
        this._syncPublicState();
        this._updateFastMoneyTimerDom();
      }, 1000);
    }

    _updateFastMoneyTimerDom() {
      const timerEl = document.getElementById("ff-fm-timer-value");
      if (timerEl && this.fastMoney) {
        timerEl.textContent = String(this.fastMoney.timeLeft);
        timerEl.classList.toggle("is-urgent", this.fastMoney.timeLeft <= 5 && this.fastMoney.timeLeft > 0);
      } else {
        this._render();
      }
    }

    pauseFastMoneyTimer() {
      this._stopFastMoneyTimer();
      this._syncPublicState();
      this._render();
    }

    resetFastMoneyTimer() {
      this._stopFastMoneyTimer();
      if (this.fastMoney) {
        this.fastMoney.timeLeft = this._getFastMoneyDuration(this.fastMoney.subPhase);
      }
      this._syncPublicState();
      this._render();
    }

    passFastMoneyQuestion() {
      if (!this.fastMoney || (this.fastMoney.subPhase !== "p1" && this.fastMoney.subPhase !== "p2")) return;
      const total = this.fastMoney.questions.length;
      if (!total) return;
      const arr = this.fastMoney.subPhase === "p2" ? this.fastMoney.p2Answers : this.fastMoney.p1Answers;
      const start = this.fastMoney.activeQIdx;
      let nextIdx = -1;
      for (let step = 1; step < total; step++) {
        const cand = (start + step) % total;
        if (!arr[cand] || !arr[cand].text) {
          nextIdx = cand;
          break;
        }
      }
      if (nextIdx >= 0) {
        this.fastMoney.activeQIdx = nextIdx;
        this._playSfx("playTileOpen");
        this._syncPublicState();
        this._render();
      } else {
        const curEmpty = !arr[start] || !arr[start].text;
        this._toast(
          curEmpty ? "ℹ️ هذا هو السؤال الوحيد المتبقي بدون إجابة!" : "✅ تم تسجيل إجابات جميع الأسئلة الخمسة!",
          "info"
        );
      }
    }

    submitFastMoneySmartAnswer(rawInput) {
      if (!this.fastMoney || (this.fastMoney.subPhase !== "p1" && this.fastMoney.subPhase !== "p2")) return;
      const typed = String(rawInput || "").trim();
      if (!typed) return;
      const activeQ = this.fastMoney.questions[this.fastMoney.activeQIdx];
      if (!activeQ) return;
      const activePlayerIdx = this.fastMoney.subPhase === "p2" ? 1 : 0;
      const matchIdx = this._matchFastMoneyAnswerIdx(activeQ.answers || [], typed);
      const pts = matchIdx >= 0 && activeQ.answers[matchIdx] ? Number(activeQ.answers[matchIdx].points) || 0 : 0;
      this.setFastMoneyAnswer(activePlayerIdx, this.fastMoney.activeQIdx, typed, pts);
    }

    setFastMoneyActiveQ(qIdx) {
      if (!this.fastMoney) return;
      const clamped = Math.max(0, Math.min(this.fastMoney.questions.length - 1, Number(qIdx) || 0));
      this.fastMoney.activeQIdx = clamped;
      this._syncPublicState();
      this._render();
    }

    setFastMoneyAnswer(playerIdx, qIdx, text, points) {
      if (!this.fastMoney) return;
      const pIdx = Number(playerIdx) === 1 ? 1 : 0;
      const idx = Math.max(0, Math.min(4, Number(qIdx) || 0));
      const cleanText = String(text || "").trim().slice(0, 60);
      const cleanPts = Math.max(0, Math.min(100, Math.round(Number(points) || 0)));

      // كشف تلقائي للتكرار عند اللاعب الثاني (بما في ذلك المرادفات المطابقة لنفس الإجابة)
      if (pIdx === 1 && cleanText) {
        const p1Text = (this.fastMoney.p1Answers[idx] && this.fastMoney.p1Answers[idx].text) || "";
        const p1Norm = normalizeAr(p1Text);
        const curNorm = normalizeAr(cleanText);
        let isDup = Boolean(p1Norm && p1Norm === curNorm);
        if (!isDup && p1Text) {
          const activeQ = this.fastMoney.questions[idx];
          if (activeQ && Array.isArray(activeQ.answers)) {
            const p1Match = this._matchFastMoneyAnswerIdx(activeQ.answers, p1Text);
            const curMatch = this._matchFastMoneyAnswerIdx(activeQ.answers, cleanText);
            if (p1Match >= 0 && p1Match === curMatch) {
              isDup = true;
            }
          }
        }
        if (isDup) {
          this.triggerFastMoneyDuplicate();
          return;
        }
      }

      const arr = pIdx === 0 ? this.fastMoney.p1Answers : this.fastMoney.p2Answers;
      arr[idx] = { text: cleanText, points: cleanPts };
      this._playSfx("playTileOpen");

      // التقدم التلقائي الدائري للسؤال التالي غير المُجاب لتسريع إدخال المقدم ودعم التخطي (Pass)
      if (cleanText && this.fastMoney.activeQIdx === idx) {
        const total = this.fastMoney.questions.length || 5;
        for (let step = 1; step < total; step++) {
          const cand = (idx + step) % total;
          if (!arr[cand] || !arr[cand].text) {
            this.fastMoney.activeQIdx = cand;
            break;
          }
        }
      }

      this._syncPublicState();
      this._render();
    }

    triggerFastMoneyDuplicate() {
      this._clearDuplicateTimer();
      this._showingDuplicateAlert = true;
      this._playSfx("playFeudDuplicate");
      this._toast("🔁 إجابة مكررة! اطلب من اللاعب الثاني إجابة مختلفة فوراً!", "warning");
      this._syncPublicState();
      this._render();
      this._duplicateOverlayTimer = setTimeout(() => {
        this._showingDuplicateAlert = false;
        this._syncPublicState();
        const el = document.getElementById("ff-duplicate-overlay");
        if (el) el.remove();
      }, 1500);
    }

    switchFastMoneyToPlayer2() {
      if (!this.fastMoney) return;
      this._stopFastMoneyTimer();
      this._fmShowHostOptions = false;
      this.fastMoney.subPhase = "p2";
      this.fastMoney.timeLeft = FAST_MONEY_P2_SECONDS;
      this.fastMoney.activeQIdx = 0;
      this._playSfx("playReveal");
      this._toast(`🙈 تم إخفاء إجابات اللاعب الأول! دور اللاعب الثاني (${FAST_MONEY_P2_SECONDS} ثانية).`, "info");
      this._syncPublicState();
      this._render();
    }

    startFastMoneyReveal() {
      if (!this.fastMoney) return;
      this._stopFastMoneyTimer();
      this.fastMoney.subPhase = "reveal";
      this.fastMoney.revealStep = 0;
      this._playSfx("playDrumroll");
      this._syncPublicState();
      this._render();
    }

    revealNextFastMoneyStep() {
      if (!this.fastMoney || this.fastMoney.subPhase !== "reveal") return;
      if (this.fastMoney.revealStep >= 10) return;
      this.fastMoney.revealStep += 1;
      const step = this.fastMoney.revealStep;
      const ans = step <= 5 ? this.fastMoney.p1Answers[step - 1] : this.fastMoney.p2Answers[step - 6];
      if (ans && ans.points > 0) {
        this._playSfx("playFeudDing");
      } else {
        this._playSfx("playFeudStrikeX");
      }
      this._checkFastMoneyGrandWin();
      this._syncPublicState();
      this._render();
    }

    revealAllFastMoney() {
      if (!this.fastMoney || this.fastMoney.subPhase !== "reveal") return;
      this.fastMoney.revealStep = 10;
      this._checkFastMoneyGrandWin(true);
      this._syncPublicState();
      this._render();
    }

    _getFastMoneyTotals() {
      if (!this.fastMoney) return { p1: 0, p2: 0, total: 0 };
      const p1 = this.fastMoney.p1Answers.reduce((s, a) => s + (Number(a.points) || 0), 0);
      const p2 = this.fastMoney.p2Answers.reduce((s, a) => s + (Number(a.points) || 0), 0);
      return { p1, p2, total: p1 + p2 };
    }

    _checkFastMoneyGrandWin(forceCheck = false) {
      if (!this.fastMoney) return;
      if (!forceCheck && this.fastMoney.revealStep < 10) {
        // تحقق إذا وصل إلى 200 نقطة قبل آخر خانة!
        let vis = 0;
        for (let i = 0; i < Math.min(5, this.fastMoney.revealStep); i++) vis += Number(this.fastMoney.p1Answers[i].points) || 0;
        for (let i = 0; i < Math.max(0, this.fastMoney.revealStep - 5); i++) vis += Number(this.fastMoney.p2Answers[i].points) || 0;
        if (vis >= FAST_MONEY_TARGET) {
          this._triggerGrandCelebration();
        }
        return;
      }
      const { total } = this._getFastMoneyTotals();
      if (total >= FAST_MONEY_TARGET) {
        this._triggerGrandCelebration();
      }
    }

    _triggerGrandCelebration() {
      this._playSfx("playVictory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }
    }

    _finishMatch() {
      this._stopFastMoneyTimer();
      this.phase = "game_over";
      if (!this._matchRecorded && window.SeenJeemArchiveStore && typeof window.SeenJeemArchiveStore.recordCompletedMatch === "function") {
        try {
          this._matchRecorded = true;
          const profileId =
            window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfile === "function"
              ? window.SeenJeemHistoryStore.getActiveProfile().id
              : "default";
          const t0 = String((this.config && this.config.teamNames && this.config.teamNames[0]) || "الفريق الأول");
          const t1 = String((this.config && this.config.teamNames && this.config.teamNames[1]) || "الفريق الثاني");
          const s0 = Math.max(0, Math.round(Number(this.scores && this.scores[0]) || 0));
          const s1 = Math.max(0, Math.round(Number(this.scores && this.scores[1]) || 0));
          window.SeenJeemArchiveStore.recordCompletedMatch({
            matchId: window.SeenJeemArchiveStore.generateMatchId("feud"),
            profileId,
            mode: "feud",
            playedAt: Date.now(),
            teams: [
              { name: t0, score: s0, color: "#22d3ee" },
              { name: t1, score: s1, color: "#fbbf24" }
            ],
            topCategory: String((this.config && this.config.packId) || "تحدي الجمهور"),
            totalQuestions: Math.max(1, Number(this.roundIndex || 0) + 1)
          });
          if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
            window.SeenJeemCloudSync.scheduleAutoSync();
          }
        } catch (_recErr) {}
      }
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "تحدي الجمهور" });
      }
      this._clearStrikeTimer();
      this._playSfx("playVictory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }
      this._syncPublicState();
      this._render();
    }

    /* =========================================================
       رسم الواجهة
       ========================================================= */
    _render() {
      if (!this.bodyEl) return;
      this._hideHostPeek();

      const prevPhase = this._lastRenderedPhase;
      const samePhase = prevPhase !== null && prevPhase === this.phase;
      const savedScrollTop = this.modalEl ? this.modalEl.scrollTop : 0;

      if (this.phase === "setup") {
        this.bodyEl.innerHTML = this._renderSetupHtml();
        this._bindSetupEvents();
      } else if (this.phase === "faceoff" || this.phase === "play_or_pass") {
        this.bodyEl.innerHTML = this._renderFaceOffHtml();
        this._bindFaceOffEvents();
      } else if (this.phase === "board" || this.phase === "steal" || this.phase === "round_end") {
        this.bodyEl.innerHTML = this._renderBoardHtml();
        this._bindBoardEvents();
      } else if (this.phase === "fast_money") {
        this.bodyEl.innerHTML = this._renderFastMoneyHtml();
        this._bindFastMoneyEvents();
      } else if (this.phase === "game_over") {
        this.bodyEl.innerHTML = this._renderGameOverHtml();
        this._bindGameOverEvents();
      }
      this._lastRenderedPhase = this.phase;
      if (this.modalEl) {
        this.modalEl.scrollTop = samePhase ? savedScrollTop : 0;
      }
      this._bindIntroEvents();
      this._bindReportQuestionButtons();
      this._runScoreOdometers();
      if (this._lastScorePop && Date.now() - this._lastScorePop.ts > 900) {
        this._lastScorePop = null;
      }
      if (this.isOpenFlag) {
        if (this.phase === "game_over") {
          this._clearPersistedSession();
        } else if (this.phase !== "setup") {
          this._persistSession();
        }
      }
    }

    _renderSetupHtml() {
      const bank = window.SeenJeemFamilyFeudBank;
      const packs = (bank && typeof bank.getPackList === "function" ? bank.getPackList() : []).filter(
        (p) => p && p.id !== "ff_fast_money"
      );
      const stats = bank ? bank.getStats(this.config.packId) : { total: 25, played: 0, remaining: 25, fastMoneyTotal: 10, sourceLabel: "المدمج" };
      const team0Players = this._getTeamPlayers(0);
      const team1Players = this._getTeamPlayers(1);
      const totalPlayers = team0Players.length + team1Players.length;
      const playerQrSvg = this._getQrSvg(this.room.playerUrl, `QR جرس اللاعبين ${this.room.roomCode}`, 152);
      const hostQrSvg = this._getQrSvg(this.room.hostUrl, `QR تحكم المقدم ${this.room.roomCode}`, 152);

      const packsHtml = `
        <div class="ff-packs-section">
          <div class="ff-label">🗂️ اختر حزمة الأسئلة (${Math.max(1, packs.length - 1)} حزم موضوعية أو شامل):</div>
          <div class="ff-packs-grid">
            ${packs
              .map(
                (p) => `
              <button
                type="button"
                class="ff-pack-card${p.coverPhoto ? " has-pack-cover" : ""}${this.config.packId === p.id ? " active" : ""}"
                data-ff-pack="${escapeHtml(p.id)}"
                style="--pack-color:${escapeHtml(p.color || "#06b6d4")}"
              >
                ${
                  p.coverPhoto
                    ? `<img src="${escapeHtml(p.coverPhoto)}" alt="" class="ff-pack-cover-img" loading="lazy" decoding="async" aria-hidden="true" onerror="this.onerror=null;this.src='src/assets/brand/default-card-cover.webp'" />
                       <div class="ff-pack-cover-overlay" aria-hidden="true"></div>`
                    : ""
                }
                <span class="ff-pack-icon">${escapeHtml(p.icon)}</span>
                <strong class="ff-pack-title">${escapeHtml(p.label)}</strong>
                ${
                  p.isUserCustom
                    ? `<span class="ff-pack-badge-pill">✨ فئتي الخاصة</span>`
                    : p.isCommunityPublic
                      ? `<span class="ff-pack-badge-pill is-community">🌍 مجتمعية</span>`
                      : ""
                }
                <span class="ff-pack-count">${p.count} سؤال</span>
              </button>
            `
              )
              .join("")}
          </div>
        </div>
      `;

      const settingsBlockHtml = `
        ${packsHtml}
        <div class="ff-settings-grid">
          <div class="ff-setting-card">
            <label class="ff-label" for="ff-team1-input">🔵 اسم الفريق الأول (مفتاح A):</label>
            <input type="text" id="ff-team1-input" class="text-input" maxlength="24" value="${escapeHtml(this.config.teamNames[0])}" placeholder="الفريق الأول" />
          </div>
          <div class="ff-setting-card">
            <label class="ff-label" for="ff-team2-input">🟠 اسم الفريق الثاني (مفتاح L):</label>
            <input type="text" id="ff-team2-input" class="text-input" maxlength="24" value="${escapeHtml(this.config.teamNames[1])}" placeholder="الفريق الثاني" />
          </div>
          <div class="ff-setting-card">
            <span class="ff-label">🔢 عدد الجولات (×1 ثم ×2 ثم ×3):</span>
            <div class="bs-pills-row">
              ${[3, 4, 5]
                .map(
                  (n) =>
                    `<button type="button" class="tactical-opt-btn${this.config.totalRounds === n ? " active" : ""}" data-ff-rounds="${n}">${n} جولات${n === 4 ? " (قياسي)" : ""}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="ff-setting-card">
            <span class="ff-label">⚡ الجولة السريعة النهائية (Fast Money):</span>
            <div class="bs-pills-row">
              <button type="button" id="ff-btn-toggle-fm" class="tactical-opt-btn${this.config.enableFastMoney ? " active" : ""}">
                ${this.config.enableFastMoney ? "⚡ مفعّلة (هدف 200 نقطة)" : "معطّلة"}
              </button>
            </div>
          </div>
        </div>

        ${
          this.entryTab === "host"
            ? `
            <div class="ff-hostmode-toggle-card${this.config.hostMode ? " is-enabled" : ""}">
              <div class="ff-hostmode-text">
                <strong>🎛️ وضع المقدم المنفصل (Host Mode — شاشة تلفزيون + تحكم من الهاتف)</strong>
                <span>تعرض هذه الشاشة اللوحة المخفية فقط بدون كشف الإجابات، بينما يتحكم المقدم بكل شيء من هاتفه عبر QR محمي بـ PIN.</span>
              </div>
              <button type="button" id="ff-btn-toggle-hostmode" class="tactical-opt-btn${this.config.hostMode ? " active" : ""}">
                ${this.config.hostMode ? "✅ مفعّل (شاشة عرض)" : "⚪ غير مفعّل"}
              </button>
            </div>
          `
            : ""
        }

        <div class="bs-word-counter-bar">
          <span>📋 بنك الأسئلة (${escapeHtml(stats.sourceLabel)}): متبقي <strong>${stats.remaining}</strong> من <strong>${stats.total}</strong> • جولة سريعة: <strong>${stats.fastMoneyTotal}</strong></span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" id="ff-btn-open-survey" class="btn btn-amber btn-xxs">🗳️ شارك في استطلاع تعليلة</button>
            <button type="button" id="ff-btn-reset-history" class="btn btn-ghost btn-xxs">🔄 تصفير السجل</button>
          </div>
        </div>
      `;

      let tabBodyHtml = "";
      if (this.entryTab === "host") {
        tabBodyHtml = `
          <section class="bs-section">
            <div class="bs-sec-head">
              <h3>📡 غرفة «تحدي الجمهور» اللاسلكية</h3>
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
                    <button type="button" id="ff-btn-create-room" class="btn btn-primary btn-lg">📡 إنشاء غرفة وتوليد رموز QR الآن</button>
                  </div>
                `
                : `
                  <div class="ff-dual-qr-grid">
                    <div class="ff-lobby-qr-box is-player-qr">
                      <div class="ff-qr-role-tag">🔔 جرس اللاعبين (Player Buzzer)</div>
                      <div class="wireless-qr-svg-wrap">${playerQrSvg}</div>
                      <div class="ff-room-code-big">${escapeHtml(this.room.roomCode)}</div>
                      <div class="wireless-qr-actions">
                        <button type="button" id="ff-btn-copy-link" class="btn btn-ghost btn-xxs">📋 نسخ رابط اللاعبين</button>
                        <a href="${escapeHtml(this.room.playerUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xxs">↗️ فتح جرس لاعب</a>
                      </div>
                    </div>

                    <div class="ff-lobby-qr-box is-host-qr">
                      <div class="ff-qr-role-tag is-host">🎛️ تحكم المقدم السري (Host Controller)</div>
                      <div class="wireless-qr-svg-wrap">${hostQrSvg}</div>
                      <div class="ff-host-pin-badge">🔑 رمز PIN للمقدم: <strong>${escapeHtml(this.room.hostPin)}</strong></div>
                      <div class="wireless-qr-actions">
                        <button type="button" id="ff-btn-copy-host-link" class="btn btn-ghost btn-xxs">📋 نسخ رابط المقدم</button>
                        <a href="${escapeHtml(this.room.hostUrl)}" target="_blank" rel="noopener" class="btn btn-amber btn-xxs">🎛️ فتح شاشة المقدم</a>
                      </div>
                    </div>
                  </div>

                  <div class="ff-teams-roster-grid" style="margin-top:12px;">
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

                  <div style="margin-top:12px;">${settingsBlockHtml}</div>

                  <div class="ff-cta-row">
                    <button type="button" id="ff-btn-start-match" class="btn btn-primary btn-lg">
                      🚀 ابدأ «تحدي الجمهور» (${totalPlayers} لاعب • ${this.config.totalRounds} جولات${this.config.hostMode ? " • وضع المقدم" : ""})
                    </button>
                    <button type="button" id="ff-btn-close-room" class="btn btn-danger-outline btn-sm">🔴 إغلاق الغرفة</button>
                  </div>
                `
            }
          </section>
        `;
      } else if (this.entryTab === "join") {
        tabBodyHtml = `
          <section class="bs-section ff-join-inline-section">
            <div class="bs-sec-head">
              <h3>📱 انضمام لغرفة قائمة (لاعب أو مقدم)</h3>
            </div>
            <p class="bs-hint">أدخل رمز الغرفة (4 أحرف) للانضمام كـ <strong>لاعب بالجرس</strong>، أو أدخل رمز <strong>Host PIN</strong> للتحكم باللعبة كـ <strong>مقدم من الهاتف</strong>.</p>
            <div class="ff-settings-grid">
              <div class="ff-setting-card">
                <label class="ff-label" for="ff-inline-room-code">🔑 رمز الغرفة (4 أحرف):</label>
                <input type="text" id="ff-inline-room-code" class="text-input ff-code-input" maxlength="4" placeholder="مثال: KMRV" autocomplete="off" autocapitalize="characters" />
              </div>
              <div class="ff-setting-card">
                <label class="ff-label" for="ff-inline-player-name">👤 اسمك (للاعبين):</label>
                <input type="text" id="ff-inline-player-name" class="text-input" maxlength="24" placeholder="اكتب اسمك هنا..." autocomplete="off" />
              </div>
              <div class="ff-setting-card">
                <label class="ff-label" for="ff-inline-host-pin">🎛️ رمز Host PIN (اختياري للمقدم فقط):</label>
                <input type="text" id="ff-inline-host-pin" class="text-input ff-code-input" maxlength="4" placeholder="4 أرقام" inputmode="numeric" autocomplete="off" />
              </div>
            </div>
            <div class="ff-inline-team-row">
              <button type="button" class="btn btn-secondary ff-inline-team-btn active" data-ff-inline-team="0">🔵 الانضمام للفريق الأول</button>
              <button type="button" class="btn btn-secondary ff-inline-team-btn" data-ff-inline-team="1">🟠 الانضمام للفريق الثاني</button>
            </div>
            <div class="ff-cta-row">
              <button type="button" id="ff-btn-open-player-mode" class="btn btn-primary btn-lg">🔔 دخول كـ لاعب (جرس) ←</button>
              <button type="button" id="ff-btn-open-host-mode" class="btn btn-amber btn-sm">🎛️ دخول كـ مقدم (Host PIN)</button>
            </div>
          </section>
        `;
      } else {
        tabBodyHtml = `
          <section class="bs-section">
            <div class="bs-sec-head">
              <h3>🖥️ وضع الجهاز الواحد (لوحة المفاتيح A / L)</h3>
              <span class="dual-status-pill is-connected">⚡ جاهز فوراً</span>
            </div>
            <p class="bs-hint">مثالي للعب السريع على شاشة واحدة: يستخدم الفريق الأول مفتاح <strong>A</strong> والفريق الثاني مفتاح <strong>L</strong> لجرس المواجهة!</p>
            ${settingsBlockHtml}
            <div class="ff-cta-row">
              <button type="button" id="ff-btn-start-local" class="btn btn-primary btn-lg">
                🚀 ابدأ المباراة الآن (${this.config.totalRounds} جولات${this.config.enableFastMoney ? " + الجولة السريعة" : ""})
              </button>
            </div>
          </section>
        `;
      }

      return `
        <div class="ff-setup-wrap">
          <div class="bs-mode-switch ff-entry-tabs" role="tablist" aria-label="طريقة لعب تحدي الجمهور">
            <button type="button" class="bs-mode-tab${this.entryTab === "local" ? " active" : ""}" data-ff-tab="local">
              🖥️ جهاز واحد (A / L)
            </button>
            <button type="button" class="bs-mode-tab${this.entryTab === "host" ? " active" : ""}" data-ff-tab="host">
              🎬 إنشاء غرفة / وضع المقدم
            </button>
            <button type="button" class="bs-mode-tab${this.entryTab === "join" ? " active" : ""}" data-ff-tab="join">
              📱 انضمام لغرفة (لاعب / مقدم)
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

      this.bodyEl.querySelectorAll("[data-ff-pack]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.config.packId = btn.dataset.ffPack || "all";
          this._syncPublicState();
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
          if ([3, 4, 5].includes(n)) {
            this.config.totalRounds = n;
            this._syncPublicState();
            this._render();
          }
        });
      });

      const fmBtn = document.getElementById("ff-btn-toggle-fm");
      if (fmBtn) {
        fmBtn.addEventListener("click", () => {
          this.config.enableFastMoney = !this.config.enableFastMoney;
          this._syncPublicState();
          this._render();
        });
      }

      const hmBtn = document.getElementById("ff-btn-toggle-hostmode");
      if (hmBtn) {
        hmBtn.addEventListener("click", () => {
          this.config.hostMode = !this.config.hostMode;
          this._syncPublicState();
          this._render();
        });
      }

      const surveyBtn = document.getElementById("ff-btn-open-survey");
      if (surveyBtn) {
        surveyBtn.addEventListener("click", () => {
          if (window.AlMaidanFeudSurveyModal && typeof window.AlMaidanFeudSurveyModal.open === "function") {
            window.AlMaidanFeudSurveyModal.open();
          }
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
              this._toast("📋 تم نسخ رابط جرس اللاعبين!", "success");
            });
          }
        });
      }

      const copyHostBtn = document.getElementById("ff-btn-copy-host-link");
      if (copyHostBtn) {
        copyHostBtn.addEventListener("click", () => {
          if (this.room.hostUrl) {
            navigator.clipboard?.writeText(this.room.hostUrl).then(() => {
              this._toast("📋 تم نسخ رابط تحكم المقدم السري!", "success");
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
          this.config.hostMode = false;
          this.startMatch();
        });
      }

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
          const u = new URL(window.location.href);
          u.search = "";
          u.searchParams.set("mode", "feud-player");
          u.searchParams.set("room", code);
          if (name) u.searchParams.set("name", name);
          u.searchParams.set("team", String(selectedInlineTeam));
          window.location.href = u.toString();
        });
      }

      const openHostBtn = document.getElementById("ff-btn-open-host-mode");
      if (openHostBtn) {
        openHostBtn.addEventListener("click", () => {
          const code = (document.getElementById("ff-inline-room-code")?.value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
          const pin = (document.getElementById("ff-inline-host-pin")?.value || "").trim().replace(/[^0-9]/g, "");
          if (code.length !== 4) {
            this._toast("⚠️ يرجى إدخال رمز الغرفة المكوّن من 4 أحرف", "warning");
            return;
          }
          const u = new URL(window.location.href);
          u.search = "";
          u.searchParams.set("mode", "feud-host");
          u.searchParams.set("room", code);
          if (pin) u.searchParams.set("pin", pin);
          window.location.href = u.toString();
        });
      }
    }

    _matchAndRevealSmartAnswer(rawInput) {
      if (!this.round || !Array.isArray(this.round.answers)) return;
      if (this.phase === "faceoff" && !this.round.buzzWinner && this.round.faceOff.firstTeamIdx === null) {
        this._matcherFeedback = { kind: "info", text: "🔔 اضغط جرس أحد الفريقين أو اختر الفريق البادئ أولاً" };
        this._toast("🔔 اضغط جرس أحد الفريقين أو اختر الفريق البادئ أولاً", "warning");
        this._render();
        return;
      }
      const typed = String(rawInput || "").trim();
      if (!typed) {
        this._matcherFeedback = { kind: "info", text: "⌨️ اكتب إجابة اللاعب للبحث عنها على اللوحة." };
        this._render();
        return;
      }
      const bank = window.SeenJeemFamilyFeudBank;
      let idx = -1;
      if (bank && typeof bank.matchAnswer === "function") {
        idx = bank.matchAnswer(this.round, typed);
      } else {
        const qNorm = normalizeAr(typed);
        idx = this.round.answers.findIndex((a) => {
          const pool = [a.text, ...(Array.isArray(a.aliases) ? a.aliases : [])];
          return pool.some((c) => {
            const cn = normalizeAr(c);
            return cn && (cn === qNorm || (qNorm.length >= 3 && (cn.includes(qNorm) || qNorm.includes(cn))));
          });
        });
      }

      if (idx >= 0 && this.round.answers[idx]) {
        const matched = this.round.answers[idx];
        this._lastMatchedIdx = idx;
        if (matched.revealed) {
          this._matcherFeedback = {
            kind: "info",
            text: `ℹ️ الإجابة #${idx + 1} «${matched.text}» مكشوفة مسبقاً!`
          };
          this._render();
          return;
        }
        this._matcherFeedback = {
          kind: "match",
          text: `✅ تطابقت مع البطاقة #${idx + 1}: «${matched.text}» (+${matched.points * this.round.multiplier} نقطة)`
        };
        this.revealAnswer(idx);
      } else {
        this._lastMatchedIdx = -1;
        this._matcherFeedback = {
          kind: "miss",
          text: `❌ لا يوجد تطابق لـ «${typed}» على اللوحة — يمكنك احتساب خطأ (X).`
        };
        this._render();
      }
    }

    _renderSmartMatcherHtml() {
      if (this._isDisplayOnlyMode()) return "";
      if (this.phase !== "faceoff" && this.phase !== "board" && this.phase !== "steal") return "";
      if (this.round && this.round.awardedToTeam !== null) return "";

      if (!this.showSmartMatcher) {
        return `
          <div style="display:flex;justify-content:center;">
            <button type="button" id="ff-btn-toggle-matcher" class="btn btn-secondary btn-xs">
              🔍 تفعيل المطابقة الذكية للإجابات (بالكتابة والمرادفات)
            </button>
          </div>
        `;
      }

      const fb = this._matcherFeedback;
      return `
        <div class="ff-smart-matcher-wrap" role="region" aria-label="المطابقة الذكية للإجابات">
          <div class="ff-smart-matcher-bar">
            <input
              type="text"
              id="ff-smart-match-input"
              class="text-input ff-smart-matcher-input"
              placeholder="اكتب إجابة اللاعب للمطابقة التلقائية (يدعم المرادفات والتطبيع العربي)..."
              autocomplete="off"
              maxlength="60"
            />
            <button type="button" id="ff-btn-smart-match-submit" class="btn btn-primary btn-sm">🔍 طابق واكشف</button>
            <button type="button" id="ff-btn-toggle-matcher" class="btn btn-ghost btn-xs" title="إخفاء شريط المطابقة">✕</button>
          </div>
          ${
            fb && fb.text
              ? `<div class="ff-smart-matcher-feedback is-${escapeHtml(fb.kind || "info")}" aria-live="polite">${escapeHtml(fb.text)}</div>`
              : ""
          }
        </div>
      `;
    }

    _renderHoldToPeekBtnHtml() {
      if (this.room.active || this._isDisplayOnlyMode() || !this.round) return "";
      if (this.phase !== "faceoff" && this.phase !== "board" && this.phase !== "steal") return "";
      const hasUnrevealed = this.round.answers.some((a) => !a.revealed);
      if (!hasUnrevealed) return "";
      return `
        <button
          type="button"
          id="ff-btn-hold-peek"
          class="btn btn-secondary btn-sm ff-hold-peek-btn"
          aria-label="كشف سري للمقدم بالضغط المطول"
        >
          👁️ كشف سري للمقدم (اضغط مطولاً)
        </button>
      `;
    }

    _showHostPeek() {
      if (this.room.active || this._isDisplayOnlyMode() || !this.round) return;
      if (this._peekActive) return;
      this._peekActive = true;

      const stage = document.getElementById("ff-studio-stage");
      if (!stage) return;

      const existing = document.getElementById("ff-host-peek-overlay");
      if (existing) existing.remove();

      const r = this.round;
      const remaining = r.answers
        .map((a, idx) => ({ ...a, rank: idx + 1 }))
        .filter((a) => !a.revealed);

      const overlay = document.createElement("div");
      overlay.id = "ff-host-peek-overlay";
      overlay.className = "ff-peek-overlay";
      overlay.setAttribute("role", "status");
      overlay.setAttribute("aria-live", "polite");
      overlay.innerHTML = `
        <div class="ff-peek-card">
          <div class="ff-peek-head">
            <strong>👁️ كشف سري للمقدم — الإجابات المتبقية (${remaining.length})</strong>
            <span>اترك الزر للإخفاء الفوري</span>
          </div>
          <div class="ff-peek-list">
            ${
              remaining.length === 0
                ? `<div class="ff-peek-empty">تم كشف جميع الإجابات!</div>`
                : remaining
                    .map((a) => {
                      const aliasesStr =
                        Array.isArray(a.aliases) && a.aliases.length > 0
                          ? `<div class="ff-peek-aliases">مرادفات: ${escapeHtml(a.aliases.join("، "))}</div>`
                          : "";
                      return `
                        <div class="ff-peek-item">
                          <span class="ff-peek-rank">#${a.rank}</span>
                          <div class="ff-peek-body">
                            <strong>${escapeHtml(a.text)}</strong>
                            ${aliasesStr}
                          </div>
                          <span class="ff-peek-pts">${a.points * r.multiplier}</span>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        </div>
      `;
      stage.appendChild(overlay);

      const onGlobalRelease = () => this._hideHostPeek();
      window.addEventListener("pointerup", onGlobalRelease);
      window.addEventListener("pointercancel", onGlobalRelease);
      window.addEventListener("blur", onGlobalRelease);
      this._peekGlobalCleanup = () => {
        window.removeEventListener("pointerup", onGlobalRelease);
        window.removeEventListener("pointercancel", onGlobalRelease);
        window.removeEventListener("blur", onGlobalRelease);
      };
    }

    _hideHostPeek() {
      this._peekActive = false;
      if (typeof this._peekGlobalCleanup === "function") {
        this._peekGlobalCleanup();
        this._peekGlobalCleanup = null;
      }
      const existing = document.getElementById("ff-host-peek-overlay");
      if (existing) existing.remove();
    }

    _bindHoldToPeekEvents() {
      const peekBtn = document.getElementById("ff-btn-hold-peek");
      if (!peekBtn) return;
      peekBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this._showHostPeek();
      });
      peekBtn.addEventListener("pointerup", () => this._hideHostPeek());
      peekBtn.addEventListener("pointerleave", () => this._hideHostPeek());
      peekBtn.addEventListener("pointercancel", () => this._hideHostPeek());
      peekBtn.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    _bindSmartMatcherEvents() {
      const toggleBtn = document.getElementById("ff-btn-toggle-matcher");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", () => {
          this.showSmartMatcher = !this.showSmartMatcher;
          if (!this.showSmartMatcher) this._matcherFeedback = null;
          this._render();
          if (this.showSmartMatcher) {
            const inp = document.getElementById("ff-smart-match-input");
            if (inp) inp.focus();
          }
        });
      }
      const submitBtn = document.getElementById("ff-btn-smart-match-submit");
      const inputEl = document.getElementById("ff-smart-match-input");
      const runMatch = () => {
        if (!inputEl) return;
        const val = inputEl.value;
        this._matchAndRevealSmartAnswer(val);
        const nextInp = document.getElementById("ff-smart-match-input");
        if (nextInp) nextInp.focus();
      };
      if (submitBtn) submitBtn.addEventListener("click", runMatch);
      if (inputEl) {
        inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            runMatch();
          }
        });
      }
    }

    _renderStudioScoreHeader() {
      const r = this.round || { roundPot: 0, multiplier: 1, activeTeamIdx: null, stealTeamIdx: null };
      const spotTeam = this.phase === "steal" ? r.stealTeamIdx : r.activeTeamIdx;
      const multBadge =
        r.multiplier === 3
          ? `<span class="ff-double-badge is-triple">🔥 ثلاثة أضعاف ×3</span>`
          : r.multiplier === 2
            ? `<span class="ff-double-badge">⚡ نقاط مضاعفة ×2</span>`
            : `<span class="ff-round-pill">الجولة ${this.roundIndex + 1} / ${this.deck.length} (×1)</span>`;

      const roomPill = this.room.active
        ? `<div class="ff-live-room-strip">
             <span>📡 الغرفة: <strong>${escapeHtml(this.room.roomCode)}</strong></span>
             ${this.config.hostMode ? `<span>🎛️ وضع المقدم نشط (PIN: <strong>${escapeHtml(this.room.hostPin)}</strong>)</span>` : ""}
           </div>`
        : "";

      const beamClass =
        spotTeam === 0 ? "is-team-0" : spotTeam === 1 ? "is-team-1" : "is-neutral";

      return `
        <div class="ff-spotlight-beam ${beamClass}" aria-hidden="true"></div>
        ${roomPill}
        <div class="ff-scoreboard-bar">
          <div class="ff-team-pillar is-team-0${spotTeam === 0 ? " has-spotlight" : ""}">
            <span class="ff-team-label">🔵 ${escapeHtml(this.config.teamNames[0])}</span>
            <strong id="ff-team-score-0" class="ff-team-score">${this.scores[0]}</strong>
            ${spotTeam === 0 ? `<span class="ff-spot-badge">${this.phase === "steal" ? "⚡ دور السرقة" : "🔦 الدور الآن"}</span>` : ""}
          </div>

          <div class="ff-pot-center">
            <span class="ff-pot-label">نقاط الجولة</span>
            <strong id="ff-pot-value-num" class="ff-pot-value">${r.roundPot}</strong>
            ${multBadge}
          </div>

          <div class="ff-team-pillar is-team-1${spotTeam === 1 ? " has-spotlight" : ""}">
            <span class="ff-team-label">🟠 ${escapeHtml(this.config.teamNames[1])}</span>
            <strong id="ff-team-score-1" class="ff-team-score">${this.scores[1]}</strong>
            ${spotTeam === 1 ? `<span class="ff-spot-badge">${this.phase === "steal" ? "⚡ دور السرقة" : "🔦 الدور الآن"}</span>` : ""}
          </div>
        </div>
      `;
    }

    _renderFaceOffHtml() {
      const r = this.round;
      const bw = r.buzzWinner;
      const fo = r.faceOff;
      const isDisplayOnly = this._isDisplayOnlyMode();
      const isPlayOrPass = this.phase === "play_or_pass";
      const winnerTeamIdx = fo.winnerTeamIdx !== null ? fo.winnerTeamIdx : bw ? bw.teamIdx : 0;

      const popInfo = this._lastScorePop && Date.now() - this._lastScorePop.ts < 1200 ? this._lastScorePop : null;
      const boardPreviewHtml = `
        <div class="ff-answers-grid ff-faceoff-board-grid is-compact">
          ${r.answers
            .map((ans, idx) => {
              const ptsShown = ans.points * r.multiplier;
              const hasPop = Boolean(popInfo && popInfo.idx === idx && ans.revealed);
              return `
                <button
                  type="button"
                  class="ff-answer-card${ans.revealed ? " is-flipped" : ""}${this._lastMatchedIdx === idx ? " is-match-flash" : ""}${hasPop ? " is-shimmer-reveal" : ""}"
                  data-ff-fo-answer="${idx}"
                  ${isDisplayOnly || isPlayOrPass ? "disabled" : ""}
                >
                  ${hasPop ? `<span class="ff-score-pop" aria-hidden="true">+${popInfo.points}</span>` : ""}
                  <div class="ff-answer-inner">
                    <div class="ff-answer-face ff-answer-front">
                      <span class="ff-rank-badge">${idx + 1}</span>
                      <span class="ff-front-dots" aria-hidden="true">• • • • •</span>
                      <span class="ff-front-hint">${isDisplayOnly ? "مخفية" : "كشف للمواجهة"}</span>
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
            .join("")}
        </div>
      `;

      const bigStrikeOverlay =
        this._showingStrikeCount > 0
          ? `<div id="ff-strike-overlay" class="ff-strike-overlay" aria-live="assertive">
              <div class="ff-strike-x-row">${"✕".repeat(this._showingStrikeCount)}</div>
            </div>`
          : "";

      if (isPlayOrPass) {
        return `
          <div id="ff-studio-stage" class="ff-studio-stage is-studio-bg">
            ${this._renderStudioOverlaysHtml()}
            ${this._renderStudioScoreHeader()}
            <div class="ff-faceoff-card ff-playpass-card">
              <div class="ff-phase-row">
                <div class="ff-phase-tag">🏆 الفائز بالمواجهة — قرار مصيري!</div>
                <button type="button" class="qrep-trigger-btn is-compact" data-ff-report-q="round" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
              </div>
              <h2 class="ff-question-banner">${escapeHtml(r.question)}</h2>
              <div class="ff-playpass-hero is-team-${winnerTeamIdx}">
                <strong>${winnerTeamIdx === 0 ? "🔵" : "🟠"} ${escapeHtml(this.config.teamNames[winnerTeamIdx])} فاز بالمواجهة!</strong>
                <span>هل تختارون لعب الجولة أم تمريرها للفريق الخصم؟</span>
              </div>
              ${
                !isDisplayOnly
                  ? `
                    <div class="ff-playpass-actions">
                      <button type="button" id="ff-btn-choose-play" class="btn btn-primary btn-lg">🎯 العب الجولة (Play)</button>
                      <button type="button" id="ff-btn-choose-pass" class="btn btn-amber btn-lg">🔄 مرّر للخصم (Pass)</button>
                    </div>
                  `
                  : `<p class="ff-local-hint">🎛️ بانتظار قرار «العب» أو «مرّر» من شاشة المقدم...</p>`
              }
            </div>
            ${boardPreviewHtml}
          </div>
        `;
      }

      const activeFaceTeam = fo.awaitingCounter
        ? fo.secondTeamIdx !== null
          ? fo.secondTeamIdx
          : 1
        : bw
          ? bw.teamIdx
          : 0;

      const msBadge =
        bw && bw.reactionMs !== null && bw.reactionMs !== undefined
          ? `<span class="ff-buzz-ms-pill">⏱️ ${bw.reactionMs} مللي ثانية</span>`
          : "";

      return `
        <div id="ff-studio-stage" class="ff-studio-stage is-studio-bg${this._shakingBoard ? " is-shaking" : ""}">
          ${this._renderStudioOverlaysHtml()}
          ${bigStrikeOverlay}
          ${this._renderStudioScoreHeader()}

          <div class="ff-faceoff-card">
            <div class="ff-phase-row">
              <div class="ff-phase-tag">⚡ مرحلة المواجهة (Face-Off)${r.multiplier > 1 ? ` • نقاط ×${r.multiplier}` : ""}</div>
              <button type="button" class="qrep-trigger-btn is-compact" data-ff-report-q="round" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
            </div>
            <h2 class="ff-question-banner">${escapeHtml(r.question)}</h2>

            ${
              bw
                ? `
                  <div class="ff-buzz-winner-box is-team-${bw.teamIdx}">
                    <div class="ff-buzz-winner-icon">🔔</div>
                    <div class="ff-buzz-winner-eyebrow">أسرع ضغطة جرس! (تم قفل جرس الخصم)</div>
                    <div class="ff-buzz-winner-name">${escapeHtml(bw.name)}</div>
                    <div class="ff-buzz-winner-team">${bw.teamIdx === 0 ? "🔵" : "🟠"} ${escapeHtml(bw.teamName)} ${msBadge}</div>
                  </div>
                  ${
                    fo.awaitingCounter
                      ? `<div class="ff-counter-banner">🔁 الدور الآن على <strong>${escapeHtml(this.config.teamNames[fo.secondTeamIdx])}</strong> لإعطاء إجابة أعلى!</div>`
                      : ""
                  }
                `
                : `
                  <div class="ff-buzz-waiting-box">
                    <div class="ff-buzz-pulse-ring">🔔</div>
                    <strong>الجرس مفتوح الآن!</strong>
                    <span>اضغط الجرس من هاتفك${this.room.active ? "" : ""} أو من لوحة المفاتيح: <kbd class="ff-kbd">A</kbd> لـ ${escapeHtml(this.config.teamNames[0])} • <kbd class="ff-kbd">L</kbd> لـ ${escapeHtml(this.config.teamNames[1])}</span>
                  </div>
                `
            }

            ${
              !isDisplayOnly
                ? `
                  <div class="ff-faceoff-actions">
                    ${
                      bw
                        ? `<button type="button" id="ff-btn-fo-miss" class="btn btn-danger btn-sm">❌ إجابة «${escapeHtml(this.config.teamNames[activeFaceTeam])}» غير موجودة</button>
                           <button type="button" id="ff-btn-reopen-buzz" class="btn btn-amber btn-sm">🔄 إعادة فتح الجرس</button>`
                        : `<button type="button" class="btn btn-primary btn-sm" data-ff-sim-buzz="0">🔔 جرس ${escapeHtml(this.config.teamNames[0])} (A)</button>
                           <button type="button" class="btn btn-amber btn-sm" data-ff-sim-buzz="1">🔔 جرس ${escapeHtml(this.config.teamNames[1])} (L)</button>`
                    }
                  </div>
                    <div class="ff-manual-team-pick">
                    <button type="button" class="btn btn-secondary btn-xs" data-ff-pick-team="0">🔵 بدء مباشر: ${escapeHtml(this.config.teamNames[0])}</button>
                    <button type="button" class="btn btn-secondary btn-xs" data-ff-pick-team="1">🟠 بدء مباشر: ${escapeHtml(this.config.teamNames[1])}</button>
                    ${this._renderHoldToPeekBtnHtml()}
                  </div>
                `
                : `<p class="ff-local-hint">🎛️ الشاشة في وضع العرض للتلفزيون — المقدم يتحكم بالكشف و Play/Pass من هاتفه.</p>`
            }
          </div>

          ${this._renderSmartMatcherHtml()}

          ${boardPreviewHtml}
        </div>
      `;
    }

    _bindFaceOffEvents() {
      this._bindSmartMatcherEvents();
      this._bindHoldToPeekEvents();
      const playBtn = document.getElementById("ff-btn-choose-play");
      const passBtn = document.getElementById("ff-btn-choose-pass");
      if (playBtn) playBtn.addEventListener("click", () => this.choosePlayOrPass("play"));
      if (passBtn) passBtn.addEventListener("click", () => this.choosePlayOrPass("pass"));

      this.bodyEl.querySelectorAll("[data-ff-pick-team]").forEach((btn) => {
        btn.addEventListener("click", () => this.beginBoardPlay(Number(btn.dataset.ffPickTeam)));
      });

      this.bodyEl.querySelectorAll("[data-ff-sim-buzz]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const t = Number(btn.dataset.ffSimBuzz) === 1 ? 1 : 0;
          const now = Date.now();
          this._applyBuzzWinner({
            uid: `manual-team-${t}`,
            name: this.config.teamNames[t],
            team: t,
            teamIdx: t,
            ts: now,
            reactionMs: this.round && this.round.buzzOpenedAt ? Math.max(0, now - this.round.buzzOpenedAt) : 0,
            source: "manual"
          });
        });
      });

      this.bodyEl.querySelectorAll("[data-ff-fo-answer]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this._isDisplayOnlyMode()) return;
          this.revealAnswer(Number(btn.dataset.ffFoAnswer));
        });
      });

      const missBtn = document.getElementById("ff-btn-fo-miss");
      if (missBtn) missBtn.addEventListener("click", () => this.triggerStrike());

      const reopenBtn = document.getElementById("ff-btn-reopen-buzz");
      if (reopenBtn) reopenBtn.addEventListener("click", () => this.reopenBuzz());
    }

    _renderBoardHtml() {
      const r = this.round;
      const isSteal = this.phase === "steal";
      const isAwarded = r.awardedToTeam !== null;
      const isLastRound = this.roundIndex + 1 >= this.deck.length;
      const unrevealedCount = r.answers.filter((a) => !a.revealed).length;
      const isDisplayOnly = this._isDisplayOnlyMode();

      const strikesHtml = [0, 1, 2]
        .map((i) => `<span class="ff-strike-slot${i < r.strikes ? " is-hit" : ""}" aria-hidden="true">✕</span>`)
        .join("");

      const popInfo = this._lastScorePop && Date.now() - this._lastScorePop.ts < 1200 ? this._lastScorePop : null;
      const cardsHtml = r.answers
        .map((ans, idx) => {
          const ptsShown = ans.points * r.multiplier;
          const hasPop = Boolean(popInfo && popInfo.idx === idx && ans.revealed);
          return `
            <button
              type="button"
              class="ff-answer-card${ans.revealed ? " is-flipped" : ""}${this._lastMatchedIdx === idx ? " is-match-flash" : ""}${hasPop ? " is-shimmer-reveal" : ""}"
              data-ff-answer-idx="${idx}"
              aria-pressed="${String(ans.revealed)}"
              ${isDisplayOnly ? "disabled" : ""}
            >
              ${hasPop ? `<span class="ff-score-pop" aria-hidden="true">+${popInfo.points}</span>` : ""}
              <div class="ff-answer-inner">
                <div class="ff-answer-face ff-answer-front">
                  <span class="ff-rank-badge">${idx + 1}</span>
                  <span class="ff-front-dots" aria-hidden="true">• • • • •</span>
                  <span class="ff-front-hint">${isDisplayOnly ? "إجابة مخفية" : "اضغط للكشف"}</span>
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

      const isRoundEnd = this.phase === "round_end";
      const nextRoundLabel = isLastRound
        ? this.config.enableFastMoney
          ? "⚡ الجولة السريعة (Fast Money) ←"
          : "🏆 إعلان البطل ←"
        : "➡️ الجولة التالية ←";

      let hostControlsHtml = "";
      if (!isDisplayOnly) {
        if (isRoundEnd) {
          hostControlsHtml = `
            <div class="ff-host-controls is-round-end">
              ${
                unrevealedCount > 0
                  ? `<button type="button" id="ff-btn-reveal-rest" class="btn btn-secondary btn-lg">👁️ كشف الإجابات المتبقية (${unrevealedCount})</button>`
                  : ""
              }
              <button type="button" id="ff-btn-next-round" class="btn btn-primary btn-lg">${nextRoundLabel}</button>
            </div>
          `;
        } else if (isSteal) {
          hostControlsHtml = `
            <div class="ff-host-controls is-contextual">
              <div class="ff-primary-controls-row">
                <button type="button" id="ff-btn-strike" class="btn btn-danger btn-lg ff-strike-btn" ${isAwarded ? "disabled" : ""}>
                  ❌ فشلت السرقة (منح النقاط للفريق الأصلي)
                </button>
                ${this._renderHoldToPeekBtnHtml()}
              </div>
              <details class="ff-more-controls">
                <summary>⚙️ خيارات إضافية للمقدم</summary>
                <div class="ff-more-controls-grid">
                  <button type="button" id="ff-btn-award-0" class="btn btn-primary btn-sm" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(this.config.teamNames[0])}</button>
                  <button type="button" id="ff-btn-award-1" class="btn btn-amber btn-sm" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(this.config.teamNames[1])}</button>
                  <button type="button" id="ff-btn-reveal-rest" class="btn btn-secondary btn-sm" ${unrevealedCount === 0 ? "disabled" : ""}>👁️ كشف الباقي (${unrevealedCount})</button>
                  <button type="button" id="ff-btn-next-round" class="btn btn-gold-outline btn-sm">➡️ تخطي للجولة التالية</button>
                </div>
              </details>
            </div>
          `;
        } else {
          hostControlsHtml = `
            <div class="ff-host-controls is-contextual">
              <div class="ff-primary-controls-row">
                <button type="button" id="ff-btn-strike" class="btn btn-danger btn-lg ff-strike-btn" ${isAwarded ? "disabled" : ""}>
                  ❌ خطأ (X) (${r.strikes}/3)
                </button>
                ${this._renderHoldToPeekBtnHtml()}
              </div>
              <details class="ff-more-controls">
                <summary>⚙️ خيارات إضافية للمقدم</summary>
                <div class="ff-more-controls-grid">
                  <button type="button" id="ff-btn-steal-now" class="btn btn-amber btn-sm">⚡ تفعيل السرقة يدوياً</button>
                  <button type="button" id="ff-btn-award-0" class="btn btn-primary btn-sm" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(this.config.teamNames[0])}</button>
                  <button type="button" id="ff-btn-award-1" class="btn btn-amber btn-sm" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(this.config.teamNames[1])}</button>
                  <button type="button" id="ff-btn-reveal-rest" class="btn btn-secondary btn-sm" ${unrevealedCount === 0 ? "disabled" : ""}>👁️ كشف الباقي (${unrevealedCount})</button>
                  <button type="button" id="ff-btn-next-round" class="btn btn-gold-outline btn-sm">➡️ تخطي للجولة التالية</button>
                </div>
              </details>
            </div>
          `;
        }
      } else {
        hostControlsHtml = `<div class="ff-display-only-footer">🎛️ وضع العرض الكامل (Host Mode) — المقدم يتحكم باللوحة لحظياً من هاتفه</div>`;
      }

      return `
        <div id="ff-studio-stage" class="ff-studio-stage is-studio-bg${this._shakingBoard ? " is-shaking" : ""}${isSteal ? " is-steal-mode is-fastmoney-bg" : ""}">
          ${this._renderStudioOverlaysHtml()}
          ${bigStrikeOverlay}
          ${this._renderStudioScoreHeader()}

          <div class="ff-question-strip">
            <h2 class="ff-question-text">${escapeHtml(r.question)}</h2>
            <div class="ff-question-strip-end">
              <button type="button" class="qrep-trigger-btn is-compact" data-ff-report-q="round" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
              <div class="ff-strikes-strip" aria-label="الأخطاء: ${r.strikes} من 3">${strikesHtml}</div>
            </div>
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

          ${this._renderSmartMatcherHtml()}

          <div class="ff-answers-grid">${cardsHtml}</div>

          ${hostControlsHtml}
        </div>
      `;
    }

    _bindBoardEvents() {
      this._bindSmartMatcherEvents();
      this._bindHoldToPeekEvents();
      this.bodyEl.querySelectorAll("[data-ff-answer-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this._isDisplayOnlyMode()) return;
          this.revealAnswer(Number(btn.dataset.ffAnswerIdx));
        });
      });
      const strikeBtn = document.getElementById("ff-btn-strike");
      if (strikeBtn) strikeBtn.addEventListener("click", () => this.triggerStrike());
      const stealBtn = document.getElementById("ff-btn-steal-now");
      if (stealBtn) stealBtn.addEventListener("click", () => this.activateStealMode());
      const aw0 = document.getElementById("ff-btn-award-0");
      if (aw0) aw0.addEventListener("click", () => this.awardRoundPot(0));
      const aw1 = document.getElementById("ff-btn-award-1");
      if (aw1) aw1.addEventListener("click", () => this.awardRoundPot(1));
      const revAll = document.getElementById("ff-btn-reveal-rest");
      if (revAll) revAll.addEventListener("click", () => this.revealAllRemainingAnswers());
      const nextBtn = document.getElementById("ff-btn-next-round");
      if (nextBtn) nextBtn.addEventListener("click", () => this.nextRound());
    }

    /* =========================================================
       واجهة الجولة السريعة النهائية (Fast Money)
       ========================================================= */
    _renderFastMoneyHtml() {
      const fm = this.fastMoney;
      if (!fm) return "";
      const isDisplayOnly = this._isDisplayOnlyMode();
      const pubFm = this._buildPublicFastMoneyState();
      const teamName = this.config.teamNames[fm.teamIdx] || "الفريق الفائز";
      const isReveal = fm.subPhase === "reveal";
      const fmSecs = this._getFastMoneyDuration(fm.subPhase);
      const pct = isReveal ? Math.min(100, Math.round((pubFm.visibleTotal / FAST_MONEY_TARGET) * 100)) : 0;

      const dupOverlay = this._showingDuplicateAlert
        ? `<div id="ff-duplicate-overlay" class="ff-strike-overlay is-duplicate" aria-live="assertive">
             <div class="ff-duplicate-banner-big">🔁 إجابة مكررة! غيّر إجابتك فوراً!</div>
           </div>`
        : "";

      const phaseBadge =
        fm.subPhase === "p1"
          ? `⚡ الجولة السريعة — دور اللاعب الأول (${FAST_MONEY_P1_SECONDS} ثانية)`
          : fm.subPhase === "p2"
            ? `🙈 الجولة السريعة — دور اللاعب الثاني (${FAST_MONEY_P2_SECONDS} ثانية • إجابات الأول مخفية!)`
            : "🎉 الكشف الحماسي لنقاط الجولة السريعة!";

      const rowsHtml = fm.questions
        .map((q, idx) => {
          const a1 = pubFm.p1Answers[idx];
          const a2 = pubFm.p2Answers[idx];
          const isActive = !isReveal && fm.activeQIdx === idx;
          const p1TextShown = isReveal
            ? a1.revealed
              ? escapeHtml(a1.text || "—")
              : "••••••"
            : fm.subPhase === "p2"
              ? "🙈 مخفية"
              : a1.filled
                ? escapeHtml(a1.text || "✓ مسجّلة")
                : "••••••";
          const p2TextShown = isReveal
            ? a2.revealed
              ? escapeHtml(a2.text || "—")
              : "••••••"
            : fm.subPhase === "p2" && a2.filled
              ? escapeHtml(a2.text || "✓ مسجّلة")
              : "••••••";
          return `
            <div class="ff-fm-board-row${isActive ? " is-active-row" : ""}" data-ff-fm-row="${idx}">
              <div class="ff-fm-cell is-p1${a1.revealed ? " is-shown" : a1.filled && fm.subPhase === "p1" ? " is-filled" : ""}">
                <span class="ff-fm-ans-text">${p1TextShown}</span>
                <strong class="ff-fm-ans-pts">${a1.revealed ? a1.points : "—"}</strong>
              </div>
              <div class="ff-fm-q-num" title="${escapeHtml(q.question)}">#${idx + 1}</div>
              <div class="ff-fm-cell is-p2${a2.revealed ? " is-shown" : a2.filled && fm.subPhase === "p2" ? " is-filled" : ""}">
                <span class="ff-fm-ans-text">${p2TextShown}</span>
                <strong class="ff-fm-ans-pts">${a2.revealed ? a2.points : "—"}</strong>
              </div>
            </div>
          `;
        })
        .join("");

      const activeQ = fm.questions[fm.activeQIdx] || fm.questions[0];
      const activePlayerIdx = fm.subPhase === "p2" ? 1 : 0;
      const currentEntry = (activePlayerIdx === 0 ? fm.p1Answers : fm.p2Answers)[fm.activeQIdx] || { text: "", points: 0 };

      const hostOptionsHtml = this._fmShowHostOptions
        ? `
          <div class="ff-fm-host-secret-drawer">
            <div class="ff-fm-quick-chips">
              ${activeQ.answers
                .map(
                  (a) =>
                    `<button type="button" class="quick-filter-chip ff-fm-ans-chip" data-ff-fm-pick-text="${escapeHtml(a.text)}" data-ff-fm-pick-pts="${a.points}">${escapeHtml(a.text)} <strong>(${a.points})</strong></button>`
                )
                .join("")}
            </div>
            <div class="ff-fm-manual-entry">
              <input type="text" id="ff-fm-custom-text" class="text-input" placeholder="إجابة مخصصة..." value="${escapeHtml(currentEntry.text)}" maxlength="60" />
              <input type="number" id="ff-fm-custom-pts" class="text-input ff-fm-pts-inp" min="0" max="100" value="${currentEntry.points}" placeholder="النقاط" />
              <button type="button" id="ff-fm-save-custom" class="btn btn-primary btn-sm">✓ حفظ يدوي</button>
            </div>
          </div>
        `
        : "";

      const hostControlsHtml = !isDisplayOnly
        ? !isReveal
          ? `
            <div class="ff-fm-host-panel">
              <div class="ff-fm-q-preview">
                <span class="ff-fm-q-tag">السؤال ${fm.activeQIdx + 1} / 5</span>
                <strong>${escapeHtml(activeQ.question)}</strong>
              </div>
              <div class="ff-fm-smart-bar">
                <input
                  type="text"
                  id="ff-fm-smart-input"
                  class="text-input ff-fm-smart-input"
                  placeholder="اكتب إجابة اللاعب واضغط Enter..."
                  autocomplete="off"
                  maxlength="60"
                />
                <button type="button" id="ff-fm-smart-submit" class="btn btn-primary btn-sm">✓ تسجيل</button>
                <button type="button" id="ff-fm-btn-pass" class="btn btn-secondary btn-sm">⏭️ تخطي (Pass)</button>
              </div>
              <div class="ff-fm-action-bar">
                <button type="button" id="ff-fm-timer-toggle" class="btn ${fm.timerRunning ? "btn-amber" : "btn-primary"} btn-sm">
                  ${fm.timerRunning ? "⏸️ إيقاف المؤقت" : `▶️ بدء ${fmSecs} ثانية`}
                </button>
                <button type="button" id="ff-fm-timer-reset" class="btn btn-secondary btn-xs">🔄 ${fmSecs}ث</button>
                ${
                  fm.subPhase === "p2"
                    ? `<button type="button" id="ff-fm-btn-duplicate" class="btn btn-danger btn-sm">🔁 إجابة مكررة (Duplicate)</button>
                       <button type="button" id="ff-fm-btn-go-reveal" class="btn btn-gold-outline btn-sm">🎉 الانتقال للكشف النهائي ←</button>`
                    : `<button type="button" id="ff-fm-btn-switch-p2" class="btn btn-gold-outline btn-sm">🙈 إخفاء والانتقال للاعب الثاني ←</button>`
                }
                <button type="button" id="ff-fm-toggle-host-opts" class="btn btn-ghost btn-xs ff-fm-host-opts-toggle">
                  ${this._fmShowHostOptions ? "🙈 إخفاء خيارات المقدم" : "👁️ إظهار خيارات المقدم"}
                </button>
              </div>
              ${hostOptionsHtml}
            </div>
          `
          : `
            <div class="ff-fm-action-bar" style="justify-content:center;margin-top:12px;">
              ${
                fm.revealStep < 10
                  ? `<button type="button" id="ff-fm-btn-reveal-next" class="btn btn-primary btn-lg">✨ كشف الإجابة التالية (${fm.revealStep + 1}/10)</button>
                     <button type="button" id="ff-fm-btn-reveal-all" class="btn btn-secondary btn-sm">👁️ كشف الكل</button>`
                  : `<button type="button" id="ff-fm-btn-finish" class="btn btn-primary btn-lg">🏆 عرض النتيجة النهائية ←</button>`
              }
            </div>
          `
        : `<div class="ff-display-only-footer">🎛️ وضع العرض للتلفزيون — المقدم يدير الجولة السريعة من هاتفه</div>`;

      return `
        <div id="ff-studio-stage" class="ff-studio-stage ff-fm-stage is-studio-bg is-fastmoney-bg">
          ${this._renderStudioOverlaysHtml()}
          ${dupOverlay}
          <div class="ff-fm-top-bar">
            <div class="ff-fm-title-block">
              <div class="ff-phase-tag">${phaseBadge}</div>
              <h2 class="ff-fm-team-heading">🏆 الفريق المتأهل: ${escapeHtml(teamName)}</h2>
            </div>
            ${
              !isReveal
                ? `<div class="ff-fm-timer-box">
                     <span class="ff-fm-timer-lbl">الوقت</span>
                     <strong id="ff-fm-timer-value" class="ff-fm-timer-val${fm.timeLeft <= 5 ? " is-urgent" : ""}">${fm.timeLeft}</strong>
                   </div>`
                : ""
            }
            <div class="ff-fm-total-box${isReveal && pubFm.visibleTotal >= FAST_MONEY_TARGET ? " is-won" : ""}">
              <span class="ff-fm-timer-lbl">المجموع / ${FAST_MONEY_TARGET}</span>
              <strong>${isReveal ? pubFm.visibleTotal : "—"}</strong>
            </div>
          </div>

          <div class="ff-fm-progress-wrap" aria-label="التقدم نحو 200 نقطة">
            <div class="ff-fm-progress-fill" style="width:${pct}%"></div>
          </div>

          ${
            pubFm.wonGrandPrize
              ? `<div class="ff-awarded-banner ff-grand-win-banner">🎊 مبرووووك! حققتم ${pubFm.visibleTotal} نقطة وفزتم بالجائزة الكبرى في الجولة السريعة! 🏆</div>`
              : isReveal && fm.revealStep >= 10
                ? `<div class="ff-steal-banner">👏 محاولة رائعة! جمعتم ${pubFm.visibleTotal} من ${FAST_MONEY_TARGET} نقطة!</div>`
                : ""
          }

          <div class="ff-fm-board-cols-head">
            <span>👤 اللاعب الأول</span>
            <span>السؤال <button type="button" class="qrep-trigger-btn is-compact" data-ff-report-q="fastmoney" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button></span>
            <span>👤 اللاعب الثاني</span>
          </div>
          <div class="ff-fm-board-grid">${rowsHtml}</div>

          ${hostControlsHtml}
        </div>
      `;
    }

    _bindReportQuestionButtons() {
      if (!this.bodyEl || !window.TaaleelahQuestionReporter) return;
      this.bodyEl.querySelectorAll("[data-ff-report-q]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const kind = btn.getAttribute("data-ff-report-q");
          if (kind === "fastmoney" && this.fastMoney && Array.isArray(this.fastMoney.questions)) {
            const fmQ = this.fastMoney.questions[this.fastMoney.activeQIdx] || this.fastMoney.questions[0];
            if (!fmQ) return;
            window.TaaleelahQuestionReporter.open({
              gameId: "audience-challenge",
              gameName: "تحدي الجمهور (الجولة السريعة)",
              categoryId: fmQ.pack || "ff_fast_money",
              categoryName: "تحدي الجمهور — الجولة السريعة",
              questionId: fmQ.id || "",
              points: 100,
              questionText: fmQ.question || "",
              sourceMode: "normal",
              questionSnapshot: {
                id: fmQ.id || "",
                pack: fmQ.pack || "ff_fast_money",
                question: fmQ.question || "",
                answers: Array.isArray(fmQ.answers) ? fmQ.answers : []
              }
            });
            return;
          }
          const r = this.round;
          if (!r || !r.questionId) return;
          const packId = r.pack || this.config.packId || "daily_life";
          window.TaaleelahQuestionReporter.open({
            gameId: "audience-challenge",
            gameName: "تحدي الجمهور",
            categoryId: packId,
            categoryName: packId,
            questionId: r.questionId,
            points: 100,
            questionText: r.question || "",
            sourceMode: "normal",
            questionSnapshot: {
              id: r.questionId,
              pack: packId,
              question: r.question || "",
              answers: Array.isArray(r.answers)
                ? r.answers.map((a) => ({
                    text: a.text,
                    points: a.points,
                    aliases: Array.isArray(a.aliases) ? a.aliases : []
                  }))
                : []
            }
          });
        });
      });
    }

    _bindFastMoneyEvents() {
      const fm = this.fastMoney;
      if (!fm || this._isDisplayOnlyMode()) return;

      this.bodyEl.querySelectorAll("[data-ff-fm-row]").forEach((row) => {
        row.addEventListener("click", () => {
          if (fm.subPhase !== "reveal") {
            this.setFastMoneyActiveQ(Number(row.dataset.ffFmRow));
          }
        });
      });

      const activePlayerIdx = fm.subPhase === "p2" ? 1 : 0;

      const smartInp = document.getElementById("ff-fm-smart-input");
      const smartSubmit = document.getElementById("ff-fm-smart-submit");
      const runSmartSubmit = () => {
        if (!smartInp) return;
        const val = smartInp.value;
        if (!val.trim()) {
          smartInp.focus();
          return;
        }
        this.submitFastMoneySmartAnswer(val);
        const nextInp = document.getElementById("ff-fm-smart-input");
        if (nextInp) nextInp.focus();
      };
      if (smartSubmit) smartSubmit.addEventListener("click", runSmartSubmit);
      if (smartInp) {
        smartInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            runSmartSubmit();
          }
        });
      }

      const passBtn = document.getElementById("ff-fm-btn-pass");
      if (passBtn) {
        passBtn.addEventListener("click", () => {
          this.passFastMoneyQuestion();
          const nextInp = document.getElementById("ff-fm-smart-input");
          if (nextInp) nextInp.focus();
        });
      }

      const toggleHostOptsBtn = document.getElementById("ff-fm-toggle-host-opts");
      if (toggleHostOptsBtn) {
        toggleHostOptsBtn.addEventListener("click", () => {
          this._fmShowHostOptions = !this._fmShowHostOptions;
          this._render();
        });
      }

      this.bodyEl.querySelectorAll("[data-ff-fm-pick-text]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.setFastMoneyAnswer(
            activePlayerIdx,
            fm.activeQIdx,
            btn.dataset.ffFmPickText || "",
            Number(btn.dataset.ffFmPickPts) || 0
          );
        });
      });

      const saveCustomBtn = document.getElementById("ff-fm-save-custom");
      if (saveCustomBtn) {
        saveCustomBtn.addEventListener("click", () => {
          const txt = document.getElementById("ff-fm-custom-text")?.value || "";
          const pts = Number(document.getElementById("ff-fm-custom-pts")?.value) || 0;
          this.setFastMoneyAnswer(activePlayerIdx, fm.activeQIdx, txt, pts);
        });
      }

      const timerToggle = document.getElementById("ff-fm-timer-toggle");
      if (timerToggle) {
        timerToggle.addEventListener("click", () => {
          if (fm.timerRunning) this.pauseFastMoneyTimer();
          else this.startFastMoneyTimer();
        });
      }
      const timerReset = document.getElementById("ff-fm-timer-reset");
      if (timerReset) timerReset.addEventListener("click", () => this.resetFastMoneyTimer());

      const dupBtn = document.getElementById("ff-fm-btn-duplicate");
      if (dupBtn) dupBtn.addEventListener("click", () => this.triggerFastMoneyDuplicate());

      const p2Btn = document.getElementById("ff-fm-btn-switch-p2");
      if (p2Btn) p2Btn.addEventListener("click", () => this.switchFastMoneyToPlayer2());

      const goRevBtn = document.getElementById("ff-fm-btn-go-reveal");
      if (goRevBtn) goRevBtn.addEventListener("click", () => this.startFastMoneyReveal());

      const revNextBtn = document.getElementById("ff-fm-btn-reveal-next");
      if (revNextBtn) revNextBtn.addEventListener("click", () => this.revealNextFastMoneyStep());

      const revAllBtn = document.getElementById("ff-fm-btn-reveal-all");
      if (revAllBtn) revAllBtn.addEventListener("click", () => this.revealAllFastMoney());

      const finBtn = document.getElementById("ff-fm-btn-finish");
      if (finBtn) finBtn.addEventListener("click", () => this._finishMatch());
    }

    _renderGameOverHtml() {
      const s0 = this.scores[0];
      const s1 = this.scores[1];
      const isDraw = s0 === s1;
      const winnerIdx = s0 >= s1 ? 0 : 1;
      const winnerName = this.config.teamNames[winnerIdx];
      const fmTotals = this.fastMoney ? this._getFastMoneyTotals() : null;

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
          ${
            fmTotals
              ? `<div class="ff-awarded-banner" style="margin-top:12px;">
                   ⚡ نتيجة الجولة السريعة (Fast Money): <strong>${fmTotals.total} / ${FAST_MONEY_TARGET}</strong>
                   ${fmTotals.total >= FAST_MONEY_TARGET ? " — 🏆 أبطال الجائزة الكبرى!" : ""}
                 </div>`
              : ""
          }
          <div class="ff-cta-row">
            ${!this.fastMoney ? `<button type="button" id="ff-btn-launch-fm-now" class="btn btn-amber btn-lg">⚡ العب الجولة السريعة (Fast Money)</button>` : ""}
            <button type="button" id="ff-btn-play-again" class="btn btn-primary btn-lg">🔄 مباراة جديدة</button>
            <button type="button" id="ff-btn-back-setup" class="btn btn-secondary btn-sm">⚙️ العودة لإعدادات الغرفة</button>
          </div>
        </div>
      `;
    }

    _bindGameOverEvents() {
      const fmNow = document.getElementById("ff-btn-launch-fm-now");
      if (fmNow) fmNow.addEventListener("click", () => this.startFastMoney());
      const againBtn = document.getElementById("ff-btn-play-again");
      if (againBtn) againBtn.addEventListener("click", () => this.startMatch());
      const backBtn = document.getElementById("ff-btn-back-setup");
      if (backBtn) {
        backBtn.addEventListener("click", () => {
          if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudBgm === "function") {
            window.SeenJeemAudio.stopFeudBgm();
          }
          if (window.SeenJeemAudio && typeof window.SeenJeemAudio.stopFeudAnnouncer === "function") {
            window.SeenJeemAudio.stopFeudAnnouncer();
          }
          this.phase = "setup";
          this.round = null;
          this.fastMoney = null;
          this._syncPublicState();
          this._render();
        });
      }
    }
  }

  window.SeenJeemFamilyFeud = new FamilyFeudController();
})();
