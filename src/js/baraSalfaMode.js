/**
 * محرك وواجهة لعبة «برا السالفة» (الوضع المحلي أوفلاين + الوضع اللاسلكي عبر Firebase + التلفزيون)
 * - آلة حالات من 8 مراحل: setup -> role_reveal -> questions -> discussion -> voting -> outsider_reveal -> outsider_guess -> round_results
 * - يدعم 3 إلى 12 لاعباً، و1 أو 2 «برا السالفة» (2 يُفعّل عند 6 لاعبين فأكثر)
 * - نقاط تراكمية (+100 للمصوّت الصحيح داخل السالفة، +100 للي برا السالفة عند تخمين الكلمة الصحيحة)
 * - عزل كامل عن لعبة «سين جيم» مع توحيد الهوية البصرية وAudio وConfetti وTV BroadcastChannel
 */
(function () {
  "use strict";

  const LAST_PLAYERS_KEY = "bara-salfa-last-players-v1";
  const MIN_PLAYERS = 3;
  const MAX_PLAYERS = 12;

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatTime(secs) {
    const s = Math.max(0, Math.floor(Number(secs) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = copy[i];
      copy[i] = copy[j];
      copy[j] = t;
    }
    return copy;
  }

  function loadSavedLocalNames() {
    try {
      const raw = localStorage.getItem(LAST_PLAYERS_KEY);
      if (!raw) return ["أحمد", "سارة", "عمر", "ليان"];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length < MIN_PLAYERS) {
        return ["أحمد", "سارة", "عمر", "ليان"];
      }
      return parsed
        .filter((x) => typeof x === "string" && x.trim())
        .map((x) => x.trim().slice(0, 24))
        .slice(0, MAX_PLAYERS);
    } catch (_err) {
      return ["أحمد", "سارة", "عمر", "ليان"];
    }
  }

  function saveLocalNames(names) {
    try {
      localStorage.setItem(LAST_PLAYERS_KEY, JSON.stringify(names.slice(0, MAX_PLAYERS)));
    } catch (_err) {}
  }

  /**
   * توليد أزواج أسئلة عادلة بحيث يسأل كل لاعب مرة ويُسأل مرة دون أن يسأل نفسه
   */
  function generateQuestionPairs(players, previousPairs = []) {
    if (!Array.isArray(players) || players.length < 2) return [];
    const prevSet = new Set(previousPairs.map((p) => `${p.askerId}->${p.targetId}`));
    let bestOrder = shuffle(players);
    for (let attempt = 0; attempt < 12; attempt++) {
      const cand = shuffle(players);
      let overlaps = 0;
      for (let i = 0; i < cand.length; i++) {
        const next = cand[(i + 1) % cand.length];
        if (prevSet.has(`${cand[i].id}->${next.id}`)) overlaps++;
      }
      bestOrder = cand;
      if (overlaps === 0) break;
    }
    return bestOrder.map((asker, i) => {
      const target = bestOrder[(i + 1) % bestOrder.length];
      return {
        askerId: asker.id,
        askerName: asker.name,
        targetId: target.id,
        targetName: target.name
      };
    });
  }

  class BaraSalfaController {
    constructor() {
      this.modalEl = null;
      this.bodyEl = null;
      this.isOpenFlag = false;

      // إعدادات الجلسة
      this.playMode = "local"; // "local" | "wireless"
      this.gameVariant = "classic"; // "classic" | "undercover"
      this.selectedCategoryId = "random"; // "random" | categoryId
      this.outsiderMode = "1"; // "1" | "2" | "random"
      this.outsiderCount = 1; // القيمة الفعلية للجولة الأخيرة
      this.outsidersKnowEachOther = true; // خيار فرعي عند تفعيل متسلّلين اثنين (في الوضع الكلاسيكي)
      this.surpriseRoundEnabled = false; // جولة المفاجأة (10% الجميع برا السالفة أو لا أحد برا السالفة) — مغلق افتراضياً
      this.discussionSeconds = 120; // 0 (بدون مؤقت) | 120 (دقيقتان) | 180 (3 دقائق) | 300 (5 دقائق)
      this.showQrOnTv = true;
      this.vipControlEnabled = true;
      this.cleanTvMode = false;
      this.customPanelOpen = false;
      this.editingCustomId = "";
      this.customFeedback = "";

      // اللاعبون والنقاط التراكمية وإحصائيات الجلسة لبطاقة النتيجة
      this.localNames = loadSavedLocalNames();
      this.scoresById = {}; // { playerId: number }
      this.sessionStatsById = {}; // { playerId: { name, insiderRounds, correctVotes, outsiderRounds, correctGuesses } }
      this.sessionId = `bs_sess_${Date.now().toString(36)}`;
      this.players = []; // [{ id, name }]

      // حالة الوضع اللاسلكي
      this.wireless = {
        active: false,
        connected: false,
        roomCode: "",
        playerUrl: "",
        joinLocked: false,
        vipUid: null,
        playersMap: {}, // { uid: { uid, name, online, joinedAt } }
        actionsMap: {}, // { uid: { readyRound, voteRound, voteTargetUid, guessRound, guessWord } }
        feedback: "",
        feedbackKind: "info"
      };

      // حالة الجولة الحالية (8 مراحل)
      this.phase = "setup"; // setup | role_reveal | questions | discussion | voting | outsider_reveal | outsider_guess | round_results
      this.roundNumber = 0;
      this.lastSecretWord = "";
      this.round = null;

      // مؤقت النقاش
      this._timerInterval = null;
      this.timerRemaining = 0;
      this.timerRunning = false;
      this.timerStatus = "idle"; // idle | running | paused | finished | unlimited
      this.timerEndAtMs = null;

      // مؤقتات ومرجع Hold-to-Reveal
      this._holdActive = false;
    }

    init() {
      this.modalEl = document.getElementById("bara-salfa-modal");
      this.bodyEl = document.getElementById("bara-salfa-body");
      const closeBtn = document.getElementById("btn-close-bara-salfa");
      const openTvBtn = document.getElementById("btn-bara-open-tv");
      const cleanTvBtn = document.getElementById("btn-bara-clean-tv");
      const exitCleanBtn = document.getElementById("btn-bara-exit-clean-tv");

      if (closeBtn) {
        closeBtn.addEventListener("click", () => this.requestClose());
      }
      if (cleanTvBtn) {
        cleanTvBtn.addEventListener("click", () => this.toggleCleanTvMode(true));
      }
      if (exitCleanBtn) {
        exitCleanBtn.addEventListener("click", () => this.toggleCleanTvMode(false));
      }
      if (openTvBtn) {
        openTvBtn.addEventListener("click", () => {
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openTVDisplayWindow === "function") {
            window.SeenJeemHostBridge.openTVDisplayWindow();
            setTimeout(() => this._syncTV(), 200);
          }
        });
      }

      // إنهاء الضغط المطوّل عند رفع الإصبع أو فقدان التركيز
      const endHold = () => this._setHoldReveal(false);
      window.addEventListener("pointerup", endHold);
      window.addEventListener("mouseup", endHold);
      window.addEventListener("touchend", endHold);
      window.addEventListener("blur", endHold);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this._persistSession();
      });
      window.addEventListener("pagehide", () => {
        this._persistSession();
      });
    }

    _persistSession() {
      const store = window.TaaleelahSessionPersistence;
      if (!store || typeof store.save !== "function") return;
      if (!this.isOpenFlag) return;
      if (this.phase === "setup") {
        store.clear("bara-salfa");
        return;
      }
      try {
        const snapshot = {
          playMode: this.playMode || "local",
          gameVariant: this.gameVariant || "classic",
          selectedCategoryId: this.selectedCategoryId || "random",
          outsiderMode: this.outsiderMode || "1",
          outsiderCount: Number(this.outsiderCount) || 1,
          outsidersKnowEachOther: Boolean(this.outsidersKnowEachOther),
          surpriseRoundEnabled: Boolean(this.surpriseRoundEnabled),
          discussionSeconds: Number(this.discussionSeconds) || 120,
          localNames: Array.isArray(this.localNames) ? this.localNames.slice(0, MAX_PLAYERS) : [],
          scoresById: this.scoresById ? JSON.parse(JSON.stringify(this.scoresById)) : {},
          sessionStatsById: this.sessionStatsById ? JSON.parse(JSON.stringify(this.sessionStatsById)) : {},
          sessionId: this.sessionId || `bs_sess_${Date.now().toString(36)}`,
          players: Array.isArray(this.players) ? JSON.parse(JSON.stringify(this.players)) : [],
          phase: this.phase,
          roundNumber: Math.max(0, Math.floor(Number(this.roundNumber) || 0)),
          lastSecretWord: String(this.lastSecretWord || ""),
          round: this.round ? JSON.parse(JSON.stringify(this.round)) : null,
          timerRemaining: Math.max(0, Math.floor(Number(this.timerRemaining) || 0)),
          timerStatus: this.timerStatus === "running" ? "paused" : this.timerStatus || "idle"
        };
        store.save("bara-salfa", snapshot);
      } catch (_err) {}
    }

    _clearPersistedSession() {
      const store = window.TaaleelahSessionPersistence;
      if (store && typeof store.clear === "function") {
        store.clear("bara-salfa");
      }
    }

    _applyPersistedSession(saved) {
      if (!saved || typeof saved !== "object" || !saved.phase || saved.phase === "setup") return false;
      this._stopDiscussionTimer();
      this._setHoldReveal(false);
      this.playMode = saved.playMode === "wireless" ? "local" : saved.playMode || "local";
      this.gameVariant = saved.gameVariant || "classic";
      this.selectedCategoryId = saved.selectedCategoryId || "random";
      this.outsiderMode = saved.outsiderMode || "1";
      this.outsiderCount = Number(saved.outsiderCount) || 1;
      this.outsidersKnowEachOther = Boolean(saved.outsidersKnowEachOther);
      this.surpriseRoundEnabled = Boolean(saved.surpriseRoundEnabled);
      this.discussionSeconds = Number(saved.discussionSeconds) || 120;
      if (Array.isArray(saved.localNames) && saved.localNames.length >= MIN_PLAYERS) {
        this.localNames = saved.localNames.slice(0, MAX_PLAYERS);
      }
      this.scoresById = saved.scoresById && typeof saved.scoresById === "object" ? saved.scoresById : {};
      this.sessionStatsById = saved.sessionStatsById && typeof saved.sessionStatsById === "object" ? saved.sessionStatsById : {};
      this.sessionId = saved.sessionId || this.sessionId;
      this.players = Array.isArray(saved.players) ? saved.players : [];
      this.phase = saved.phase;
      this.roundNumber = Math.max(0, Math.floor(Number(saved.roundNumber) || 0));
      this.lastSecretWord = String(saved.lastSecretWord || "");
      this.round = saved.round && typeof saved.round === "object" ? saved.round : null;
      this.timerRemaining = Math.max(0, Math.floor(Number(saved.timerRemaining) || 0));
      this.timerRunning = false;
      this.timerStatus = saved.timerStatus === "running" ? "paused" : saved.timerStatus || "idle";
      this.timerEndAtMs = null;
      return true;
    }

    isOpen() {
      return this.isOpenFlag;
    }

    open(options = null) {
      if (!this.modalEl) this.init();
      if (!this.modalEl) return;
      this.isOpenFlag = true;
      this.modalEl.classList.add("open");
      this.modalEl.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      let resumed = false;
      if (options && options.resumeState) {
        resumed = this._applyPersistedSession(options.resumeState);
      }
      this._render();
      this._syncTV();
      if (resumed) {
        this._toast("▶️ تمت متابعة لعبة «برا السالفة» من حيث توقفت!", "success");
      }
    }

    requestClose() {
      if (this.phase !== "setup" || this.wireless.active) {
        if (this.wireless.active) {
          this.closeWirelessRoom();
        }
      }
      this.close();
    }

    close() {
      this.isOpenFlag = false;
      this._stopDiscussionTimer();
      this._setHoldReveal(false);
      this.toggleCleanTvMode(false);
      this._clearPersistedSession();
      if (this.modalEl) {
        this.modalEl.classList.remove("open");
        this.modalEl.setAttribute("aria-hidden", "true");
      }
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) document.body.style.overflow = "";
      this._syncTV();
    }

    toggleCleanTvMode(forceState = null) {
      const next = typeof forceState === "boolean" ? forceState : !this.cleanTvMode;
      this.cleanTvMode = next;
      if (this.modalEl) {
        this.modalEl.classList.toggle("is-clean-tv-mode", next);
      }
      const exitBtn = document.getElementById("btn-bara-exit-clean-tv");
      if (exitBtn) exitBtn.hidden = !next;
      if (this.isOpenFlag) this._render();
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

    _getServerNowMs() {
      const sync = window.SeenJeemBaraSalfaSync;
      return sync && typeof sync.getServerNowMs === "function" ? sync.getServerNowMs() : Date.now();
    }

    _getActivePlayersList() {
      if (this.playMode === "wireless") {
        return Object.values(this.wireless.playersMap || {})
          .filter((p) => p && p.uid && p.name)
          .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0))
          .slice(0, MAX_PLAYERS)
          .map((p) => ({
            id: p.uid,
            name: String(p.name).trim(),
            avatar: typeof p.avatar === "string" ? p.avatar.trim() : ""
          }));
      }
      return this.localNames
        .map((name, idx) => ({ id: `lp_${idx}`, name: name.trim(), avatar: "" }))
        .filter((p) => p.name)
        .slice(0, MAX_PLAYERS);
    }

    _getStandingsList() {
      const list = this.players.length > 0 ? this.players : this._getActivePlayersList();
      return list
        .map((p) => ({
          id: p.id,
          name: p.name,
          score: Number(this.scoresById[p.id]) || 0
        }))
        .sort((a, b) => b.score - a.score);
    }

    /* =========================================================
       إدارة الغرفة اللاسلكية (/baraRooms/{roomCode})
       ========================================================= */
    async createWirelessRoom() {
      const sync = window.SeenJeemBaraSalfaSync;
      if (!sync) return;
      if (!sync.isConfigured()) {
        this.wireless.feedbackKind = "warning";
        this.wireless.feedback = "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — تأكد من الاتصال بالإنترنت.";
        this._render();
        return;
      }
      this.wireless.feedbackKind = "info";
      this.wireless.feedback = "⏳ جاري إنشاء غرفة «برا السالفة» اللاسلكية وتوليد رمز QR...";
      this._render();

      try {
        const info = await sync.createRoom({
          initialPublicState: this._buildFirebasePublicState(),
          vipEnabled: this.vipControlEnabled,
          onPlayers: (map) => {
            this.wireless.playersMap = map && typeof map === "object" ? map : {};
            if (!this.wireless.joinLocked) {
              Object.keys(this.wireless.playersMap).forEach((uid) => sync.approvePlayerUid(uid));
            }
            this._reconcileVipUid();
            if (this.phase === "setup") {
              this._syncWirelessAndTV();
            }
            this._render();
          },
          onPlayerActions: (map) => {
            this.wireless.actionsMap = map && typeof map === "object" ? map : {};
            this._handleIncomingWirelessActions();
          },
          onVipCommand: (cmd) => this._handleVipCommand(cmd),
          onConnectionState: (isConn) => {
            this.wireless.connected = isConn;
            this._render();
          }
        });

        this.wireless.active = true;
        this.wireless.connected = true;
        this.wireless.roomCode = info.roomCode;
        this.wireless.playerUrl = info.playerUrl;
        this.wireless.joinLocked = false;
        this.wireless.vipUid = null;
        this.wireless.playersMap = {};
        this.wireless.actionsMap = {};
        this.wireless.feedbackKind = "success";
        this.wireless.feedback = `✅ الغرفة ${info.roomCode} جاهزة — اطلب من اللاعبين مسح QR أو إدخال الرمز للانضمام.`;
        this._syncWirelessAndTV();
        this._render();
        this._toast(`📡 غرفة برا السالفة ${info.roomCode} جاهزة!`, "success");
      } catch (err) {
        this.wireless.feedbackKind = "error";
        const msg = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this.wireless.feedback = `❌ ${msg}`;
        this._render();
      }
    }

    async closeWirelessRoom() {
      const sync = window.SeenJeemBaraSalfaSync;
      if (sync) await sync.closeRoom();
      this.wireless.active = false;
      this.wireless.connected = false;
      this.wireless.roomCode = "";
      this.wireless.playerUrl = "";
      this.wireless.joinLocked = false;
      this.wireless.vipUid = null;
      this.wireless.playersMap = {};
      this.wireless.actionsMap = {};
      this.wireless.feedback = "تم إغلاق وحذف الغرفة اللاسلكية بنجاح.";
      this.wireless.feedbackKind = "info";
      if (this.playMode === "wireless" && this.phase !== "setup") {
        this.phase = "setup";
        this.round = null;
        this._stopDiscussionTimer();
      }
      this._syncTV();
      this._render();
      this._toast("🔴 تم إغلاق وحذف غرفة برا السالفة", "info");
    }

    async toggleWirelessLock() {
      if (!this.wireless.active || !window.SeenJeemBaraSalfaSync) return;
      this.wireless.joinLocked = !this.wireless.joinLocked;
      await window.SeenJeemBaraSalfaSync.setJoinLocked(this.wireless.joinLocked);
      this._syncWirelessAndTV();
      this._render();
      this._toast(
        this.wireless.joinLocked ? "🔒 تم قفل الانضمام للغرفة" : "🔓 تم فتح الانضمام للغرفة",
        "info"
      );
    }

    _reconcileVipUid() {
      const sync = window.SeenJeemBaraSalfaSync;
      if (!this.wireless.active || !sync) return;
      const connectedSorted = Object.values(this.wireless.playersMap || {})
        .filter((p) => p && p.uid && p.name)
        .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));

      let nextVip = null;
      if (this.vipControlEnabled && connectedSorted.length > 0) {
        const stillHere = connectedSorted.find((p) => p.uid === this.wireless.vipUid);
        nextVip = stillHere ? stillHere.uid : connectedSorted[0].uid;
      }

      if (nextVip !== this.wireless.vipUid) {
        this.wireless.vipUid = nextVip;
        sync.setVipMeta({ vipUid: nextVip, vipEnabled: this.vipControlEnabled });
      }
    }

    async setVipManually(targetUid) {
      if (!this.wireless.active || !targetUid || !this.wireless.playersMap[targetUid]) return;
      this.vipControlEnabled = true;
      this.wireless.vipUid = targetUid;
      if (window.SeenJeemBaraSalfaSync) {
        await window.SeenJeemBaraSalfaSync.setVipMeta({ vipUid: targetUid, vipEnabled: true });
      }
      const pName = this.wireless.playersMap[targetUid].name || "اللاعب";
      this._syncWirelessAndTV();
      this._render();
      this._toast(`👑 تم نقل شارة التحكم (VIP) إلى «${pName}»`, "success");
    }

    async toggleVipControlEnabled() {
      this.vipControlEnabled = !this.vipControlEnabled;
      if (this.wireless.active) {
        this._reconcileVipUid();
        if (window.SeenJeemBaraSalfaSync) {
          await window.SeenJeemBaraSalfaSync.setVipMeta({
            vipEnabled: this.vipControlEnabled,
            vipUid: this.vipControlEnabled ? this.wireless.vipUid : null
          });
        }
        this._syncWirelessAndTV();
      }
      this._render();
    }

    _handleVipCommand(cmd) {
      if (!cmd || typeof cmd.type !== "string" || !this.wireless.active || !this.vipControlEnabled) return;
      if (!this.wireless.vipUid || cmd.uid !== this.wireless.vipUid) return;
      const p = cmd.payload && typeof cmd.payload === "object" ? cmd.payload : {};

      switch (cmd.type) {
        case "SET_CATEGORY":
          if (this.phase === "setup" && typeof p.categoryId === "string") {
            this.selectedCategoryId = p.categoryId || "random";
            this._syncWirelessAndTV();
            this._render();
          }
          break;
        case "TOGGLE_LOCK":
          if (this.phase === "setup") this.toggleWirelessLock();
          break;
        case "START_ROUND":
          if (this.phase === "setup" && this._getActivePlayersList().length >= MIN_PLAYERS) {
            this.startRound();
          }
          break;
        case "ADVANCE_TO_QUESTIONS":
          if (this.phase === "role_reveal") this.enterDiscussionPhase();
          break;
        case "NEXT_PAIR":
          if (this.phase === "questions" || this.phase === "discussion") this.stepQuestionPair(1);
          break;
        case "PREV_PAIR":
          if (this.phase === "questions" || this.phase === "discussion") this.stepQuestionPair(-1);
          break;
        case "SKIP_TO_DISCUSSION":
          if (this.phase === "questions") this.enterDiscussionPhase();
          break;
        case "TOGGLE_TIMER":
          if (this.phase === "discussion") this.toggleDiscussionTimer();
          break;
        case "GO_VOTING":
          if (this.phase === "discussion" || this.phase === "questions") this.enterVotingPhase();
          break;
        case "CLOSE_VOTING":
          if (this.phase === "voting") this.enterOutsiderRevealPhase();
          break;
        case "GO_GUESS":
          if (this.phase === "outsider_reveal") {
            if (this._shouldRunGuessPhase()) this.enterOutsiderGuessPhase();
            else this.finalizeRoundResults();
          }
          break;
        case "NEW_ROUND":
          if (this.phase === "round_results") this.startRound();
          break;
        default:
          break;
      }
    }

    async kickWirelessPlayer(uid) {
      if (!this.wireless.active || !window.SeenJeemBaraSalfaSync || !uid) return;
      const pName =
        (this.wireless.playersMap[uid] && this.wireless.playersMap[uid].name) || "اللاعب";
      const res = await window.SeenJeemBaraSalfaSync.kickPlayer(uid);
      if (res && res.ok) {
        delete this.wireless.playersMap[uid];
        delete this.wireless.actionsMap[uid];
        this._reconcileVipUid();
        this._syncWirelessAndTV();
        this._render();
        this._toast(`🚫 تم طرد «${pName}» من الغرفة`, "warning");
      }
    }

    _handleIncomingWirelessActions() {
      if (this.playMode !== "wireless" || !this.round) return;
      const r = this.round;
      const actions = this.wireless.actionsMap || {};

      if (this.phase === "role_reveal") {
        r.readyIds = this.players
          .filter((p) => actions[p.id] && Number(actions[p.id].readyRound) === this.roundNumber)
          .map((p) => p.id);
        this._syncWirelessAndTV();
        this._render();
      } else if (this.phase === "voting") {
        this.players.forEach((p) => {
          const act = actions[p.id];
          if (act && Number(act.voteRound) === this.roundNumber && act.voteTargetUid && act.voteTargetUid !== p.id) {
            if (this.players.some((t) => t.id === act.voteTargetUid)) {
              r.votes[p.id] = act.voteTargetUid;
            }
          }
        });
        this._syncWirelessAndTV();
        this._render();
      } else if (this.phase === "outsider_guess") {
        r.outsiderIds.forEach((oid) => {
          const act = actions[oid];
          if (act && Number(act.guessRound) === this.roundNumber && typeof act.guessWord === "string" && act.guessWord) {
            r.outsiderGuesses[oid] = act.guessWord;
          }
        });
        const allGuessed = r.outsiderIds.every((oid) => Boolean(r.outsiderGuesses[oid]));
        if (allGuessed && r.outsiderIds.length > 0) {
          this.finalizeRoundResults();
          return;
        }
        this._syncWirelessAndTV();
        this._render();
      }
    }

    /* =========================================================
       بناء الحزم المنقّاة (Firebase publicState + TV displayView)
       ========================================================= */
    _buildDiscussionTimerDescriptor() {
      if (this.discussionSeconds === 0) {
        return { status: "unlimited", durationMs: 0, endAtMs: null, remainingMs: 0 };
      }
      return {
        status: this.timerStatus,
        durationMs: this.discussionSeconds * 1000,
        endAtMs: this.timerStatus === "running" ? this.timerEndAtMs : null,
        remainingMs: Math.max(0, this.timerRemaining) * 1000
      };
    }

    _buildFirebasePublicState() {
      const r = this.round;
      const roster = (this.phase === "setup" ? this._getActivePlayersList() : this.players).map((p) => ({
        id: p.id,
        name: p.name,
        score: Number(this.scoresById[p.id]) || 0
      }));

      const allowOutsiderReveal =
        this.phase === "outsider_reveal" || this.phase === "outsider_guess" || this.phase === "round_results";
      const allowChoices = this.phase === "outsider_guess" || this.phase === "round_results";
      const allowSecretWord =
        this.phase === "round_results" ||
        (this.phase === "outsider_reveal" && r && (r.gameVariant === "undercover" || Boolean(r.surpriseType)));

      const currentPair =
        r && r.pairs && r.pairs[r.pairIndex] ? r.pairs[r.pairIndex] : null;

      const bank = window.SeenJeemBaraSalfaBank;
      const availableCategories =
        this.phase === "setup" && bank
          ? [
              { id: "random", name: "فئة عشوائية", icon: "🎲" },
              ...bank.getAllCategories().map((c) => ({ id: c.id, name: c.name, icon: c.icon }))
            ]
          : null;

      const hideExactOutsiderCount = Boolean(
        r && (r.outsiderMode === "random" || r.surpriseRoundEnabled) && !allowOutsiderReveal
      );

      return {
        phase: this.phase,
        roundNumber: this.roundNumber,
        gameVariant: r ? r.gameVariant : this.gameVariant,
        joinLocked: Boolean(this.wireless.joinLocked),
        vipUid: this.vipControlEnabled ? this.wireless.vipUid || null : null,
        selectedCategoryId: this.selectedCategoryId,
        availableCategories,
        categoryName: r ? r.category.name : "",
        categoryIcon: r ? r.category.icon : "🕵️",
        outsiderCount: hideExactOutsiderCount ? null : r ? r.outsiderIds.length : this.outsiderCount,
        outsiderMode: r ? r.outsiderMode : this.outsiderMode,
        surpriseRoundEnabled: Boolean(r ? r.surpriseRoundEnabled : this.surpriseRoundEnabled),
        playersRoster: roster,
        readyIds: r && this.phase === "role_reveal" ? (r.readyIds || []).slice() : [],
        votedIds: r && this.phase === "voting" ? Object.keys(r.votes || {}) : [],
        currentPair: this.phase === "questions" || this.phase === "discussion" ? currentPair : null,
        pairIndex: r ? r.pairIndex : 0,
        totalPairs: r && r.pairs ? r.pairs.length : 0,
        questionCycle: r ? r.questionCycle : 1,
        timer: this.phase === "discussion" ? this._buildDiscussionTimerDescriptor() : null,
        // بروتوكول منع التسريب الصارم: الخيارات في مرحلة التخمين فقط، والكلمة السرية بعد كشف الحقيقة
        guessChoices: allowChoices && r ? r.guessChoices.slice() : null,
        outsiderGuessedIds: this.phase === "outsider_guess" && r ? Object.keys(r.outsiderGuesses || {}) : [],
        revealData: allowOutsiderReveal && r
          ? {
              gameVariant: r.gameVariant,
              surpriseType: r.surpriseType || null,
              outsiderIds: r.outsiderIds.slice(),
              outsiderNames: r.outsiderIds.map((id) => this._findPlayerName(id)),
              voteBreakdown: r.voteBreakdown || [],
              topVotedIds: r.topVotedIds || [],
              secretWord: allowSecretWord ? r.secretWord : null,
              undercoverWord: allowSecretWord && r.gameVariant === "undercover" ? r.undercoverWord : null,
              outsiderGuesses: this.phase === "round_results" ? { ...r.outsiderGuesses } : null,
              roundScores: this.phase === "round_results" ? r.roundScores || [] : null,
              standings: this.phase === "round_results" ? this._getStandingsList() : null
            }
          : null
      };
    }

    buildSanitizedDisplayPayload() {
      const base = this._buildFirebasePublicState();
      const r = this.round;
      return {
        ...base,
        playMode: this.playMode,
        roomCode: this.wireless.active ? this.wireless.roomCode : "",
        playerUrl: this.wireless.active ? this.wireless.playerUrl : "",
        showQrOnTv: Boolean(this.wireless.active && this.showQrOnTv),
        localRevealPlayerName:
          this.playMode === "local" && this.phase === "role_reveal" && r && this.players[r.revealIdx]
            ? this.players[r.revealIdx].name
            : "",
        localRevealIndex: r ? r.revealIdx : 0,
        localVoterName:
          this.playMode === "local" && this.phase === "voting" && r && this.players[r.voteIdx]
            ? this.players[r.voteIdx].name
            : "",
        localVoterIndex: r ? r.voteIdx : 0,
        discussionRemainingSeconds: this.timerRemaining,
        discussionTotalSeconds: this.discussionSeconds,
        discussionTimerRunning: this.timerRunning
      };
    }

    _syncTV() {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
        window.SeenJeemHostBridge.broadcastTV();
      }
    }

    _syncWirelessAndTV({ skipWireless = false } = {}) {
      this._syncTV();
      if (!skipWireless && this.playMode === "wireless" && this.wireless.active && window.SeenJeemBaraSalfaSync) {
        window.SeenJeemBaraSalfaSync.publishPublicState(this._buildFirebasePublicState());
      }
    }

    _findPlayerName(id) {
      const p = this.players.find((x) => x.id === id);
      return p ? p.name : "لاعب";
    }

    /* =========================================================
       بدء جولة جديدة والانتقال بين المراحل الثماني
       ========================================================= */
    async startRound() {
      const bank = window.SeenJeemBaraSalfaBank;
      if (!bank) return;

      const activePlayers = this._getActivePlayersList();
      if (activePlayers.length < MIN_PLAYERS) {
        this._toast(`يلزم وجود ${MIN_PLAYERS} لاعبين على الأقل لبدء اللعبة`, "warning");
        return;
      }

      if (this.phase === "setup" && window.AdInterstitialModal) {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "برا السالفة" });
        if (!proceed) return;
      }

      // تصفير أي أسماء فارغة وحفظ الأسماء المحلية
      if (this.playMode === "local") {
        saveLocalNames(activePlayers.map((p) => p.name));
      }

      this.players = activePlayers;
      if (typeof window.trackEvent === "function") {
        window.trackEvent("game_start", {
          game_name: "برا السالفة",
          players_count: this.players.length
        });
      }
      this.players.forEach((p) => {
        if (this.scoresById[p.id] === undefined) this.scoresById[p.id] = 0;
      });

      // تحديد جولة المفاجأة (احتمال 10%: 5% الجميع برا السالفة / 5% لا أحد برا السالفة)
      let surpriseType = null;
      if (this.surpriseRoundEnabled && Math.random() < 0.1) {
        surpriseType = Math.random() < 0.5 ? "all_outsiders" : "no_outsiders";
      }

      // تحديد عدد اللي «برا السالفة» الفعلي لهذه الجولة
      const canHaveTwo = this.players.length >= 4;
      let effectiveOutsiders = 1;
      if (surpriseType === "all_outsiders") {
        effectiveOutsiders = this.players.length;
      } else if (surpriseType === "no_outsiders") {
        effectiveOutsiders = 0;
      } else if (this.outsiderMode === "2" && canHaveTwo) {
        effectiveOutsiders = 2;
      } else if (this.outsiderMode === "random" && canHaveTwo) {
        effectiveOutsiders = Math.random() < 0.5 ? 1 : 2;
      } else {
        effectiveOutsiders = 1;
      }
      this.outsiderCount = effectiveOutsiders;

      let catId = this.selectedCategoryId;
      let drawn = null;

      if (this.gameVariant === "undercover" && typeof bank.drawUndercoverPairAndChoices === "function") {
        drawn = bank.drawUndercoverPairAndChoices(catId, { excludeWord: this.lastSecretWord });
      } else {
        if (catId === "random") {
          const randCat = bank.pickRandomCategory();
          if (!randCat) {
            this._toast("لا توجد فئات صالحة في بنك الكلمات!", "warning");
            return;
          }
          catId = randCat.id;
        }
        drawn = bank.drawWordAndChoices(catId, { excludeWord: this.lastSecretWord });
      }

      if (!drawn) {
        this._toast("تعذّر سحب كلمة من الفئة المختارة (تأكد من وجود 8 كلمات على الأقل).", "warning");
        return;
      }
      if (drawn.cycled) {
        this._toast("🔄 انتهت كلمات هذه الفئة فتم تصفير سجلها تلقائياً لبدء دورة جديدة!", "info");
      }

      this.roundNumber += 1;
      this.lastSecretWord = drawn.secretWord;
      const shuffledIds = shuffle(this.players.map((p) => p.id));
      const outsiderIds = shuffledIds.slice(0, effectiveOutsiders);
      const outsiderSet = new Set(outsiderIds);
      const pairs = generateQuestionPairs(this.players);

      // تعيين الكلمة المعروضة لكل لاعب (خاصة في طور الكلمة المزدوجة أو جولة المفاجأة)
      const playerWordsById = {};
      const decoyChoicesPool = shuffle(
        (drawn.guessChoices || []).filter((w) => w && w !== drawn.secretWord)
      );
      this.players.forEach((p, idx) => {
        const isOut = outsiderSet.has(p.id);
        if (this.gameVariant === "undercover") {
          if (surpriseType === "all_outsiders") {
            const altPool = [drawn.secretWord, drawn.undercoverWord, ...decoyChoicesPool].filter(Boolean);
            playerWordsById[p.id] = altPool[idx % altPool.length] || drawn.undercoverWord || drawn.secretWord;
          } else if (isOut) {
            playerWordsById[p.id] = drawn.undercoverWord || decoyChoicesPool[0] || drawn.secretWord;
          } else {
            playerWordsById[p.id] = drawn.secretWord;
          }
        } else {
          playerWordsById[p.id] = isOut ? null : drawn.secretWord;
        }
      });

      this.round = {
        gameVariant: this.gameVariant,
        outsiderMode: this.outsiderMode,
        surpriseRoundEnabled: Boolean(this.surpriseRoundEnabled),
        surpriseType,
        category: drawn.category,
        secretWord: drawn.secretWord,
        undercoverWord: drawn.undercoverWord || null,
        playerWordsById,
        guessChoices: drawn.guessChoices,
        outsiderIds,
        outsidersKnowEachOther:
          this.gameVariant === "classic" &&
          !surpriseType &&
          effectiveOutsiders === 2 &&
          Boolean(this.outsidersKnowEachOther),
        pairs,
        pairIndex: 0,
        questionCycle: 1,
        // مرحلة كشف الأدوار
        revealIdx: 0,
        peekedCurrent: false,
        readyIds: [],
        // مرحلة التصويت
        voteIdx: 0,
        voterReadyToPick: false,
        votes: {}, // { voterId: targetId }
        voteCounts: {},
        voteBreakdown: [],
        topVotedIds: [],
        // مرحلة تخمين اللي برا السالفة
        guessOutsiderIdx: 0,
        guessReadyToPick: false,
        outsiderGuesses: {}, // { outsiderId: word }
        roundScores: []
      };

      this._stopDiscussionTimer();
      this.timerRemaining = this.discussionSeconds;
      this.timerRunning = false;
      this.timerStatus = this.discussionSeconds === 0 ? "unlimited" : "idle";
      this.timerEndAtMs = null;

      this.phase = "role_reveal";
      this._setHoldReveal(false);
      this._playSfx("playTileOpen");

      if (this.playMode === "wireless" && this.wireless.active && window.SeenJeemBaraSalfaSync) {
        this.wireless.actionsMap = {};
        const rolesByUid = {};
        this.players.forEach((p) => {
          const isOutsider = outsiderSet.has(p.id);
          const isUndercover = this.gameVariant === "undercover";
          const partnerNames =
            !isUndercover && isOutsider && this.round.outsidersKnowEachOther
              ? outsiderIds.filter((oid) => oid !== p.id).map((oid) => this._findPlayerName(oid))
              : [];
          const assignedWord = playerWordsById[p.id];
          rolesByUid[p.id] = {
            roundNumber: this.roundNumber,
            // في طور الكلمة المزدوجة لا نخبر اللاعب أنه «برا السالفة» أثناء الكشف
            isOutsider: isUndercover ? false : isOutsider,
            isUndercoverMode: isUndercover,
            categoryName: drawn.category.name,
            categoryIcon: drawn.category.icon,
            secretWord: assignedWord,
            partnerNames
          };
        });
        await window.SeenJeemBaraSalfaSync.publishPrivateRolesAndResetActions(rolesByUid);
      }

      this._syncWirelessAndTV();
      this._render();
    }

    _shouldRunGuessPhase() {
      const r = this.round;
      if (!r) return false;
      if (r.gameVariant !== "classic") return false;
      if (r.surpriseType) return false;
      return Array.isArray(r.outsiderIds) && r.outsiderIds.length > 0;
    }

    _setHoldReveal(active) {
      this._holdActive = Boolean(active);
      const card = document.getElementById("bs-local-secret-card");
      const btn = document.getElementById("bs-btn-hold-reveal");
      if (card) card.classList.toggle("is-revealed", this._holdActive);
      if (btn) btn.classList.toggle("is-holding", this._holdActive);
      if (this._holdActive && this.round && !this.round.peekedCurrent) {
        this.round.peekedCurrent = true;
        const nextBtn = document.getElementById("bs-btn-next-reveal");
        if (nextBtn) nextBtn.disabled = false;
      }
    }

    advanceLocalRoleReveal() {
      if (!this.round) return;
      this._setHoldReveal(false);
      this.round.revealIdx += 1;
      this.round.peekedCurrent = false;
      this._playSfx("playTileOpen");
      if (this.round.revealIdx >= this.players.length) {
        this.enterDiscussionPhase();
      } else {
        this._syncWirelessAndTV();
        this._render();
      }
    }

    enterQuestionsPhase() {
      this.enterDiscussionPhase();
    }

    stepQuestionPair(delta) {
      if (!this.round) return;
      const next = this.round.pairIndex + delta;
      if (next < 0) return;
      if (next >= this.round.pairs.length) {
        // توليد دورة أسئلة جديدة متوازنة تلقائياً لضمان استمرار مشاركة الجميع
        this.startSecondQuestionCycle();
        return;
      }
      this.round.pairIndex = next;
      this._playSfx("playTileOpen");
      this._syncWirelessAndTV();
      this._render();
    }

    startSecondQuestionCycle() {
      if (!this.round) return;
      const extraPairs = generateQuestionPairs(this.players, this.round.pairs);
      this.round.pairs = extraPairs;
      this.round.pairIndex = 0;
      this.round.questionCycle += 1;
      this._playSfx("playLifeline");
      this._syncWirelessAndTV();
      this._render();
    }

    /* =========================================================
       مرحلة النقاش ومؤقت النقاش بالطوابع الزمنية
       ========================================================= */
    _stopDiscussionTimer() {
      if (this._timerInterval) {
        clearInterval(this._timerInterval);
        this._timerInterval = null;
      }
    }

    enterDiscussionPhase() {
      if (!this.round) return;
      this.phase = "discussion";
      this._stopDiscussionTimer();
      this.timerRemaining = this.discussionSeconds;
      if (this.discussionSeconds > 0) {
        this.timerRunning = true;
        this.timerStatus = "running";
        this.timerEndAtMs = this._getServerNowMs() + this.timerRemaining * 1000;
        this._startDiscussionInterval();
      } else {
        this.timerRunning = false;
        this.timerStatus = "unlimited";
        this.timerEndAtMs = null;
      }
      this._playSfx("playReveal");
      this._syncWirelessAndTV();
      this._render();
    }

    _startDiscussionInterval() {
      this._stopDiscussionTimer();
      this._timerInterval = setInterval(() => {
        if (!this.timerRunning || this.phase !== "discussion") {
          this._stopDiscussionTimer();
          return;
        }
        this.timerRemaining = Math.max(0, this.timerRemaining - 1);
        if (this.timerRemaining > 0 && this.timerRemaining <= 10) {
          this._playSfx("playTick", this.timerRemaining <= 5);
        }
        const el = document.getElementById("bs-disc-timer-num");
        if (el) {
          el.textContent = formatTime(this.timerRemaining);
          el.classList.toggle("danger", this.timerRemaining <= 10);
        }
        if (this.timerRemaining === 0) {
          this._stopDiscussionTimer();
          this.timerRunning = false;
          this.timerStatus = "finished";
          this.timerEndAtMs = null;
          this._playSfx("playTimeUp");
          this._toast("⏰ انتهى وقت النقاش! حان وقت التصويت السري.", "warning");
          this._syncWirelessAndTV({ skipWireless: false });
          this._render();
        } else {
          // تحديث التلفزيون المحلي فقط دون كتابة كل ثانية إلى Firebase
          this._syncWirelessAndTV({ skipWireless: true });
        }
      }, 1000);
    }

    toggleDiscussionTimer() {
      if (this.phase !== "discussion" || this.discussionSeconds === 0) return;
      if (this.timerRunning) {
        this._stopDiscussionTimer();
        this.timerRunning = false;
        this.timerStatus = "paused";
        this.timerEndAtMs = null;
      } else if (this.timerRemaining > 0) {
        this.timerRunning = true;
        this.timerStatus = "running";
        this.timerEndAtMs = this._getServerNowMs() + this.timerRemaining * 1000;
        this._startDiscussionInterval();
      }
      this._syncWirelessAndTV();
      this._render();
    }

    resetDiscussionTimer() {
      if (this.phase !== "discussion" || this.discussionSeconds === 0) return;
      this._stopDiscussionTimer();
      this.timerRemaining = this.discussionSeconds;
      this.timerRunning = false;
      this.timerStatus = "idle";
      this.timerEndAtMs = null;
      this._syncWirelessAndTV();
      this._render();
    }

    /* =========================================================
       مرحلة التصويت السري -> كشف اللي برا السالفة -> تخمين الكلمة -> النتائج
       ========================================================= */
    enterVotingPhase() {
      if (!this.round) return;
      this._stopDiscussionTimer();
      this.timerRunning = false;
      this.phase = "voting";
      this.round.voteIdx = 0;
      this.round.voterReadyToPick = false;
      this.round.votes = {};
      this._playSfx("playTileOpen");
      this._syncWirelessAndTV();
      this._render();
    }

    recordLocalVote(targetId) {
      if (!this.round || this.phase !== "voting") return;
      const voter = this.players[this.round.voteIdx];
      if (!voter || !targetId || targetId === voter.id) return;
      this.round.votes[voter.id] = targetId;
      this.round.voteIdx += 1;
      this.round.voterReadyToPick = false;
      this._playSfx("playTileOpen");
      if (this.round.voteIdx >= this.players.length) {
        this.enterOutsiderRevealPhase();
      } else {
        this._syncWirelessAndTV();
        this._render();
      }
    }

    enterOutsiderRevealPhase() {
      if (!this.round) return;
      const r = this.round;
      const counts = {};
      r.voteBreakdown = this.players.map((voter) => {
        const targetId = r.votes[voter.id] || null;
        if (targetId) counts[targetId] = (counts[targetId] || 0) + 1;
        return {
          voterId: voter.id,
          voterName: voter.name,
          targetId,
          targetName: targetId ? this._findPlayerName(targetId) : "لم يصوّت"
        };
      });

      const maxVotes = Object.values(counts).reduce((m, c) => Math.max(m, c), 0);
      r.topVotedIds = maxVotes > 0 ? Object.keys(counts).filter((id) => counts[id] === maxVotes) : [];
      r.voteCounts = counts;

      this.phase = "outsider_reveal";
      this._playSfx("playDrumroll");
      this._syncWirelessAndTV();
      this._render();
    }

    enterOutsiderGuessPhase() {
      if (!this.round) return;
      this.phase = "outsider_guess";
      this.round.guessOutsiderIdx = 0;
      this.round.guessReadyToPick = false;
      this.round.outsiderGuesses = {};
      this._playSfx("playReveal");
      this._syncWirelessAndTV();
      this._render();
    }

    recordLocalOutsiderGuess(word) {
      if (!this.round || this.phase !== "outsider_guess" || !word) return;
      const oid = this.round.outsiderIds[this.round.guessOutsiderIdx];
      if (!oid) return;
      this.round.outsiderGuesses[oid] = word;
      this.round.guessOutsiderIdx += 1;
      this.round.guessReadyToPick = false;
      this._playSfx("playTileOpen");
      if (this.round.guessOutsiderIdx >= this.round.outsiderIds.length) {
        this.finalizeRoundResults();
      } else {
        this._syncWirelessAndTV();
        this._render();
      }
    }

    _isOutsiderCaughtByMajority(outsiderId) {
      const r = this.round;
      if (!r) return false;
      const totalValidVotes = Object.keys(r.votes || {}).length;
      if (totalValidVotes === 0) return false;
      const votesForMe = Number(r.voteCounts && r.voteCounts[outsiderId]) || 0;
      if (votesForMe <= 0) return false;
      const strictMajority = votesForMe > totalValidVotes / 2;
      const soleTopPlurality =
        Array.isArray(r.topVotedIds) &&
        r.topVotedIds.length === 1 &&
        r.topVotedIds[0] === outsiderId &&
        votesForMe >= 2;
      return strictMajority || soleTopPlurality;
    }

    finalizeRoundResults() {
      if (!this.round) return;
      const r = this.round;
      const outsiderSet = new Set(r.outsiderIds);

      r.roundScores = this.players.map((p) => {
        const isOutsider = outsiderSet.has(p.id);
        let delta = 0;
        let correctVote = false;
        let correctGuess = false;
        let survivedVote = false;
        const reasons = [];

        if (r.surpriseType === "no_outsiders") {
          reasons.push("جولة مفاجأة — لا أحد برا السالفة!");
        } else if (r.surpriseType === "all_outsiders") {
          const caught = this._isOutsiderCaughtByMajority(p.id);
          if (!caught) {
            delta += 100;
            survivedVote = true;
            reasons.push("نجا من أغلبية الأصوات في جولة المفاجأة (+100)");
          } else {
            reasons.push("حصل على أغلبية الأصوات في جولة المفاجأة");
          }
        } else if (isOutsider) {
          const caught = this._isOutsiderCaughtByMajority(p.id);
          if (!caught) {
            delta += 100;
            survivedVote = true;
            reasons.push("لم يحصل على أغلبية الأصوات (+100)");
          } else {
            reasons.push("كشفته أغلبية الأصوات");
          }

          if (r.gameVariant === "classic") {
            const guessed = r.outsiderGuesses[p.id] || "";
            if (guessed === r.secretWord) {
              delta += 100;
              correctGuess = true;
              reasons.push(`خمّن الكلمة الصحيحة «${r.secretWord}» (+100)`);
            } else if (guessed) {
              reasons.push(`خمّن «${guessed}» (خطأ)`);
            }
          } else if (r.undercoverWord) {
            reasons.push(`كلمته المزدوجة: «${r.undercoverWord}»`);
          }
        } else {
          const votedId = r.votes[p.id] || "";
          if (votedId && outsiderSet.has(votedId)) {
            delta += 100;
            correctVote = true;
            reasons.push(`صوّت بشكل صحيح على «${this._findPlayerName(votedId)}» (+100)`);
          } else {
            reasons.push(votedId ? `صوّت على «${this._findPlayerName(votedId)}» (خطأ)` : "لم يصوّت");
          }
        }

        const reason = reasons.join(" • ");
        this.scoresById[p.id] = (Number(this.scoresById[p.id]) || 0) + delta;
        if (!this.sessionStatsById[p.id]) {
          this.sessionStatsById[p.id] = {
            id: p.id,
            name: p.name,
            insiderRounds: 0,
            correctVotes: 0,
            outsiderRounds: 0,
            correctGuesses: 0
          };
        }
        const st = this.sessionStatsById[p.id];
        st.name = p.name;
        if (isOutsider) {
          st.outsiderRounds += 1;
          if (correctGuess) st.correctGuesses += 1;
        } else {
          st.insiderRounds += 1;
          if (correctVote) st.correctVotes += 1;
        }
        return {
          id: p.id,
          name: p.name,
          isOutsider,
          survivedVote,
          correctGuess,
          correctVote,
          delta,
          totalScore: this.scoresById[p.id],
          reason
        };
      });

      // حفظ إحصائيات الجولة في قاعة المشاهير (matchArchiveStore.js) بمعرّف فريد لمنع التكرار
      if (
        window.SeenJeemArchiveStore &&
        typeof window.SeenJeemArchiveStore.recordBaraSalfaRound === "function"
      ) {
        const profileId =
          window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfileId === "function"
            ? window.SeenJeemHistoryStore.getActiveProfileId()
            : "default";
        window.SeenJeemArchiveStore.recordBaraSalfaRound({
          roundId: `${this.sessionId}_r${this.roundNumber}`,
          profileId,
          playedAt: Date.now(),
          categoryName: r.category.name,
          players: r.roundScores.map((s) => ({
            name: s.name,
            isOutsider: s.isOutsider,
            points: s.delta,
            correctVote: !s.isOutsider && s.delta > 0,
            correctGuess: s.isOutsider && s.delta > 0
          }))
        });
      }

      this.phase = "round_results";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "برا السالفة" });
      }
      this._playSfx("playVictory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }
      if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
        window.SeenJeemCloudSync.scheduleAutoSync();
      }
      this._syncWirelessAndTV();
      this._render();
    }

    returnToCategorySelect() {
      this._stopDiscussionTimer();
      this.phase = "setup";
      this.round = null;
      this._syncWirelessAndTV();
      this._render();
    }

    /* =========================================================
       رسم الواجهة الكاملة لجميع المراحل الـ 8
       ========================================================= */
    _render() {
      if (!this.bodyEl) return;

      if (this.phase === "setup") {
        this.bodyEl.innerHTML = this._renderSetupHtml();
        this._bindSetupEvents();
      } else if (this.phase === "role_reveal") {
        this.bodyEl.innerHTML = this._renderRoleRevealHtml();
        this._bindRoleRevealEvents();
      } else if (this.phase === "questions") {
        this.bodyEl.innerHTML = this._renderQuestionsHtml();
        this._bindQuestionsEvents();
      } else if (this.phase === "discussion") {
        this.bodyEl.innerHTML = this._renderDiscussionHtml();
        this._bindDiscussionEvents();
      } else if (this.phase === "voting") {
        this.bodyEl.innerHTML = this._renderVotingHtml();
        this._bindVotingEvents();
      } else if (this.phase === "outsider_reveal") {
        this.bodyEl.innerHTML = this._renderOutsiderRevealHtml();
        this._bindOutsiderRevealEvents();
      } else if (this.phase === "outsider_guess") {
        this.bodyEl.innerHTML = this._renderOutsiderGuessHtml();
        this._bindOutsiderGuessEvents();
      } else if (this.phase === "round_results") {
        this.bodyEl.innerHTML = this._renderResultsHtml();
        this._bindResultsEvents();
      }
      if (this.isOpenFlag) {
        if (this.phase === "setup") {
          this._clearPersistedSession();
        } else {
          this._persistSession();
        }
      }
    }

    _renderSetupHtml() {
      const bank = window.SeenJeemBaraSalfaBank;
      const categories = bank ? bank.getAllCategories() : [];
      const activePlayers = this._getActivePlayersList();
      const canHaveTwoOutsiders = activePlayers.length >= 4;
      if (!canHaveTwoOutsiders && (this.outsiderMode === "2" || this.outsiderMode === "random")) {
        this.outsiderMode = "1";
      }

      const customCats = bank ? bank.loadCustomCategories() : [];
      const editingCat = this.editingCustomId ? customCats.find((c) => c.id === this.editingCustomId) : null;
      const isUndercover = this.gameVariant === "undercover";

      // عداد الكلمات / الأزواج المتبقية للفئة المختارة حالياً
      let activeStats = { total: 0, played: 0, remaining: 0 };
      let statsLabel = "إجمالي الكلمات المتبقية";
      if (bank) {
        if (isUndercover && typeof bank.getUndercoverStats === "function") {
          activeStats = bank.getUndercoverStats(this.selectedCategoryId);
          statsLabel =
            this.selectedCategoryId === "random"
              ? "أزواج الكلمة المزدوجة المتبقية"
              : "أزواج هذه الفئة المتبقية";
        } else if (this.selectedCategoryId === "random" && typeof bank.getTotalBankStats === "function") {
          activeStats = bank.getTotalBankStats();
          statsLabel = "إجمالي الكلمات غير الملعوبة";
        } else {
          activeStats = bank.getCategoryStats(this.selectedCategoryId);
          statsLabel = "الكلمات المتبقية في الفئة المختارة";
        }
      }
      const isCategoryDepleted = activeStats.total > 0 && activeStats.remaining === 0;

      const catsHtml = `
        <button type="button" class="bs-cat-chip${this.selectedCategoryId === "random" ? " active" : ""}" data-bs-cat="random">
          <span class="bs-cat-ico">🎲</span>
          <span class="bs-cat-name">فئة عشوائية</span>
          <span class="bs-cat-meta">${isUndercover && bank ? `${bank.getUndercoverStats("random").remaining}/${bank.getUndercoverStats("random").total} زوج` : `${categories.length} فئة متاحة`}</span>
        </button>
        ${categories
          .map((c) => {
            const st = isUndercover && typeof bank.getUndercoverStats === "function"
              ? bank.getUndercoverStats(c.id)
              : bank.getCategoryStats(c.id);
            const depleted = st.total > 0 && st.remaining === 0;
            return `
              <button type="button" class="bs-cat-chip${this.selectedCategoryId === c.id ? " active" : ""}${depleted ? " is-depleted" : ""}" data-bs-cat="${escapeHtml(c.id)}">
                <span class="bs-cat-ico">${escapeHtml(c.icon)}</span>
                <span class="bs-cat-name">${escapeHtml(c.name)}</span>
                <span class="bs-cat-meta">${depleted ? "نفدت (0)" : `${st.remaining}/${st.total} متبقية`}</span>
              </button>
            `;
          })
          .join("")}
      `;

      const localPlayersHtml = `
        <div class="bs-section">
          <div class="bs-sec-head">
            <h3>👥 اللاعبون (${this.localNames.length} / ${MAX_PLAYERS})</h3>
            <span class="bs-hint">من 3 إلى 12 لاعباً — تُحفظ الأسماء تلقائياً</span>
          </div>
          <div class="bs-add-player-row">
            <input type="text" id="bs-new-player-input" class="text-input" maxlength="24" placeholder="اكتب اسم لاعب واضغط Enter أو إضافة..." autocomplete="off" />
            <button type="button" id="bs-btn-add-player" class="btn btn-primary btn-sm" ${this.localNames.length >= MAX_PLAYERS ? "disabled" : ""}>+ إضافة</button>
          </div>
          <div class="bs-players-chips">
            ${this.localNames
              .map(
                (name, idx) => `
              <span class="bs-player-chip">
                <span>${idx + 1}. ${escapeHtml(name)}</span>
                ${
                  this.localNames.length > MIN_PLAYERS
                    ? `<button type="button" class="bs-chip-del" data-bs-del-player="${idx}" aria-label="حذف ${escapeHtml(name)}">✕</button>`
                    : ""
                }
              </span>
            `
              )
              .join("")}
          </div>
        </div>
      `;

      const wl = this.wireless;
      const wlPlayers = this._getActivePlayersList();
      const qrSvg =
        wl.active && wl.playerUrl && window.SeenJeemQR
          ? window.SeenJeemQR.toSVG(wl.playerUrl, { size: 176, margin: 3, ariaLabel: `QR غرفة برا السالفة ${wl.roomCode}` })
          : "";

      const wirelessLobbyHtml = `
        <div class="bs-section bs-wireless-lobby">
          <div class="bs-sec-head">
            <h3>📡 غرفة «برا السالفة» اللاسلكية</h3>
            <span class="dual-status-pill ${wl.active && wl.connected ? "is-connected" : "is-single"}">
              ${!wl.active ? "⚪ غير مفتوحة" : wl.connected ? `🟢 متصلة (${wl.roomCode})` : "🟡 يعيد الاتصال..."}
            </span>
          </div>
          ${
            wl.feedback
              ? `<div class="wireless-feedback-box is-${escapeHtml(wl.feedbackKind)}">${escapeHtml(wl.feedback)}</div>`
              : ""
          }
          <div class="bs-wl-init-row">
            <button type="button" id="bs-btn-toggle-vip-enabled" class="btn ${this.vipControlEnabled ? "btn-amber" : "btn-secondary"} btn-xs">
              ${this.vipControlEnabled ? "👑 تحكم اللاعب الأول (VIP): مفعّل" : "👑 تحكم اللاعب الأول (VIP): معطّل"}
            </button>
          </div>
          ${
            !wl.active
              ? `<div class="bs-wl-init-row">
                  <button type="button" id="bs-btn-create-room" class="btn btn-primary btn-sm">📡 فتح غرفة لاسلكية الآن</button>
                  <span class="bs-hint">يمسح اللاعبون رمز QR بهواتفهم لتلقّي أدوارهم السرية والتصويت مباشرة.</span>
                </div>`
              : `
                <div class="bs-wl-active-grid">
                  <div class="bs-wl-qr-col">
                    <div class="wireless-qr-svg-wrap">${qrSvg}</div>
                    <div class="wireless-player-code-display">رمز الغرفة: <strong>${escapeHtml(wl.roomCode)}</strong></div>
                    <div class="wireless-qr-actions">
                      <button type="button" id="bs-btn-copy-url" class="btn btn-ghost btn-xxs">📋 نسخ الرابط</button>
                      <a href="${escapeHtml(wl.playerUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xxs">↗️ فتح شاشة لاعب</a>
                    </div>
                  </div>
                  <div class="bs-wl-players-col">
                    <div class="bs-wl-guard-row">
                      <button type="button" id="bs-btn-toggle-lock" class="btn ${wl.joinLocked ? "btn-amber" : "btn-secondary"} btn-xs">
                        ${wl.joinLocked ? "🔒 مقفلة (افتح)" : "🔓 قفل الانضمام"}
                      </button>
                      <button type="button" id="bs-btn-toggle-tv-qr" class="btn btn-gold-outline btn-xs">
                        ${this.showQrOnTv ? "🙈 إخفاء QR من التلفزيون" : "📺 إظهار QR على التلفزيون"}
                      </button>
                      <button type="button" id="bs-btn-enter-clean-tv" class="btn btn-primary btn-xs">
                        📺 وضع العرض الكامل (بدون أزرار)
                      </button>
                      <button type="button" id="bs-btn-close-room" class="btn btn-danger-outline btn-xs">🔴 إغلاق وحذف الغرفة الآن</button>
                    </div>
                    <div class="bs-wl-roster-head">اللاعبون المنضمّون (${wlPlayers.length} / ${MAX_PLAYERS}):</div>
                    <div class="bs-wl-roster-list">
                      ${
                        wlPlayers.length === 0
                          ? `<div class="wireless-device-empty">بانتظار انضمام اللاعبين عبر مسح QR أو إدخال رمز الغرفة...</div>`
                          : wlPlayers
                              .map((p) => {
                                const isVip = Boolean(this.vipControlEnabled && wl.vipUid === p.id);
                                return `
                                  <div class="wireless-device-row${isVip ? " is-vip-row" : ""}">
                                    <div class="wireless-device-meta">
                                      <span class="wireless-device-online-dot"></span>
                                      <strong>${isVip ? "👑 " : ""}${p.avatar ? `${escapeHtml(p.avatar)} ` : ""}${escapeHtml(p.name)}</strong>
                                      ${isVip ? `<span class="bs-vip-tag">VIP</span>` : ""}
                                      <span class="bs-mini-score">${Number(this.scoresById[p.id]) || 0} نقطة</span>
                                    </div>
                                    <div class="bs-row-btns">
                                      ${
                                        !isVip
                                          ? `<button type="button" class="btn btn-gold-outline btn-xxs" data-bs-make-vip="${escapeHtml(p.id)}" title="نقل شارة تحكم الجلسة إلى هذا اللاعب">👑 VIP</button>`
                                          : ""
                                      }
                                      <button type="button" class="btn btn-danger-outline btn-xxs" data-bs-kick="${escapeHtml(p.id)}">🚫 طرد</button>
                                    </div>
                                  </div>
                                `;
                              })
                              .join("")
                      }
                    </div>
                  </div>
                </div>
              `
          }
        </div>
      `;

      const customPanelHtml = this.customPanelOpen
        ? `
          <div class="bs-custom-panel">
            <div class="bs-sec-head">
              <h4>✨ إدارة الفئات الخاصة (بحد أدنى 8 كلمات لكل فئة)</h4>
              <button type="button" id="bs-btn-close-custom" class="btn btn-ghost btn-xxs">✕ إغلاق</button>
            </div>
            <div class="bs-custom-form-row">
              <input type="text" id="bs-custom-icon" class="text-input bs-icon-input" maxlength="6" value="${escapeHtml(editingCat ? editingCat.icon : "✨")}" placeholder="✨" aria-label="أيقونة الفئة" />
              <input type="text" id="bs-custom-name" class="text-input" maxlength="40" value="${escapeHtml(editingCat ? editingCat.name : "")}" placeholder="اسم الفئة الخاصة (مثال: شلّة الجامعة)" />
            </div>
            <textarea id="bs-custom-words" class="text-input bs-words-textarea" rows="5" placeholder="اكتب كل كلمة في سطر منفصل (8 كلمات على الأقل)...">${escapeHtml(editingCat ? editingCat.words.join("\n") : "")}</textarea>
            ${this.customFeedback ? `<div class="bs-custom-feedback">${escapeHtml(this.customFeedback)}</div>` : ""}
            <div class="bs-custom-actions">
              <button type="button" id="bs-btn-save-custom" class="btn btn-primary btn-xs">${editingCat ? "💾 حفظ التعديلات" : "➕ حفظ الفئة الخاصة"}</button>
              ${editingCat ? `<button type="button" id="bs-btn-cancel-edit-custom" class="btn btn-ghost btn-xs">إلغاء التعديل</button>` : ""}
            </div>
            ${
              customCats.length > 0
                ? `<div class="bs-custom-list">
                    ${customCats
                      .map(
                        (c) => `
                      <div class="bs-custom-item">
                        <span>${escapeHtml(c.icon)} <strong>${escapeHtml(c.name)}</strong> (${c.words.length} كلمة)</span>
                        <div class="bs-custom-item-btns">
                          <button type="button" class="btn btn-secondary btn-xxs" data-bs-edit-custom="${escapeHtml(c.id)}">✏️ تعديل</button>
                          <button type="button" class="btn btn-danger-outline btn-xxs" data-bs-del-custom="${escapeHtml(c.id)}">🗑️ حذف</button>
                        </div>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>
        `
        : "";

      const canStart = activePlayers.length >= MIN_PLAYERS && (this.playMode === "local" || this.wireless.active);

      return `
        <div class="bs-setup-wrap">
          <!-- التبديل بين الوضع المحلي والوضع اللاسلكي -->
          <div class="bs-mode-switch" role="tablist" aria-label="وضع لعب برا السالفة">
            <button type="button" class="bs-mode-tab${this.playMode === "local" ? " active" : ""}" data-bs-mode="local">
              📱 جهاز واحد (أوفلاين)
            </button>
            <button type="button" class="bs-mode-tab${this.playMode === "wireless" ? " active" : ""}" data-bs-mode="wireless">
              📱 اللعب عبر الهواتف
            </button>
          </div>

          ${this.playMode === "local" ? localPlayersHtml : wirelessLobbyHtml}

          <!-- إعدادات الجولة المتطورة -->
          <div class="bs-section bs-options-grid">
            <!-- 1) طور اللعب: كلاسيكي أم الكلمة المزدوجة (Undercover) -->
            <div class="bs-opt-block bs-opt-wide">
              <span class="bs-opt-label">🎭 طور اللعب:</span>
              <div class="bs-variant-grid">
                <button type="button" class="bs-variant-card${this.gameVariant === "classic" ? " active" : ""}" data-bs-variant="classic">
                  <strong>🕵️ الوضع الكلاسيكي</strong>
                  <span>«برا السالفة» يرى عبارة «أنت برا السالفة!» فقط، وله فرصة تخمين الكلمة في النهاية.</span>
                </button>
                <button type="button" class="bs-variant-card${this.gameVariant === "undercover" ? " active" : ""}" data-bs-variant="undercover">
                  <strong>🎭 طور الكلمة المزدوجة (Undercover)</strong>
                  <span>«برا السالفة» يحصل على كلمة قريبة جداً (مثل: منسف / مقلوبة) دون أن يعلم أنه المختلف!</span>
                </button>
              </div>
            </div>

            <!-- 2) عدد اللي برا السالفة + جولة المفاجأة -->
            <div class="bs-opt-block">
              <span class="bs-opt-label">🕵️ عدد اللي «برا السالفة»:</span>
              <div class="bs-pills-row">
                <button type="button" class="tactical-opt-btn${this.outsiderMode === "1" ? " active" : ""}" data-bs-outsiders="1">1 لاعب</button>
                <button type="button" class="tactical-opt-btn${this.outsiderMode === "2" ? " active" : ""}" data-bs-outsiders="2" ${!canHaveTwoOutsiders ? "disabled title='يتطلب 4 لاعبين فأكثر'" : ""}>
                  2 لاعبين ${!canHaveTwoOutsiders ? "(4+)" : ""}
                </button>
                <button type="button" class="tactical-opt-btn${this.outsiderMode === "random" ? " active" : ""}" data-bs-outsiders="random" ${!canHaveTwoOutsiders ? "disabled title='يتطلب 4 لاعبين فأكثر'" : ""}>
                  🎲 عشوائي (1–2)
                </button>
              </div>
              ${
                this.gameVariant === "classic" && (this.outsiderMode === "2" || this.outsiderMode === "random") && canHaveTwoOutsiders
                  ? `<div class="bs-two-imposter-meta">
                      <button type="button" id="bs-btn-toggle-know-each-other" class="tactical-opt-btn${this.outsidersKnowEachOther ? " active" : ""}">
                        🤝 عند وجود متسلّلين: يعرفان بعضهما؟ ${this.outsidersKnowEachOther ? "نعم ✅" : "لا (سري)"}
                      </button>
                    </div>`
                  : ""
              }

              <!-- مفتاح تفعيل جولة المفاجأة (مغلق افتراضياً) -->
              <div class="bs-surprise-toggle-row">
                <button type="button" id="bs-btn-toggle-surprise" class="bs-surprise-toggle${this.surpriseRoundEnabled ? " active" : ""}" aria-pressed="${String(this.surpriseRoundEnabled)}">
                  <span class="bs-surprise-title">🎲 جولة المفاجأة: <strong>${this.surpriseRoundEnabled ? "مفعّلة ✅" : "مغلقة"}</strong></span>
                  <span class="bs-surprise-desc">احتمال 10% بكل جولة أن يكون «الجميع برا السالفة» أو «لا أحد برا السالفة»!</span>
                </button>
              </div>
            </div>

            <!-- 3) مؤقت النقاش الاختياري -->
            <div class="bs-opt-block">
              <span class="bs-opt-label">⏱️ مؤقت النقاش الاختياري:</span>
              <div class="bs-pills-row">
                ${[
                  { v: 0, l: "بدون مؤقت" },
                  { v: 120, l: "دقيقتان" },
                  { v: 180, l: "3 دقائق" },
                  { v: 300, l: "5 دقائق" }
                ]
                  .map(
                    (o) =>
                      `<button type="button" class="tactical-opt-btn${this.discussionSeconds === o.v ? " active" : ""}" data-bs-timer="${o.v}">${o.l}</button>`
                  )
                  .join("")}
              </div>
              <span class="bs-hint">يتضمن زر إيقاف مؤقت وتنبيهاً صوتياً فور انتهاء الوقت.</span>
            </div>
          </div>

          <!-- اختيار الفئة + عداد الكلمات المتبقية وزر إعادة تصفير الكلمات -->
          <div class="bs-section">
            <div class="bs-sec-head">
              <h3>🎯 اختر الفئة (12 فئة مدمجة + فئاتك الخاصة)</h3>
              <div class="bs-cat-tools">
                <button type="button" id="bs-btn-toggle-custom" class="btn btn-gold-outline btn-xxs">✨ فئات خاصة</button>
                <button type="button" id="bs-btn-reset-cat-hist" class="btn ${isCategoryDepleted ? "btn-amber" : "btn-ghost"} btn-xxs" title="إعادة تصفير الكلمات الملعوبة في الفئة المختارة أو الكل">
                  🔄 إعادة تصفير الكلمات
                </button>
              </div>
            </div>
            <div class="bs-word-counter-bar${isCategoryDepleted ? " is-depleted" : ""}">
              <span>📚 ${statsLabel}: <strong>${activeStats.remaining}</strong> من <strong>${activeStats.total}</strong>${isCategoryDepleted ? " — نفدت الكلمات، اضغط «إعادة تصفير الكلمات» أو ابدأ جولة لتصفيرها تلقائياً!" : ""}</span>
            </div>
            ${customPanelHtml}
            <div class="bs-categories-grid">${catsHtml}</div>
          </div>

          <div class="bs-footer-cta">
            <button type="button" id="bs-btn-start-round" class="btn btn-primary btn-lg" ${!canStart ? "disabled" : ""}>
              🚀 ابدأ الجولة ${this.roundNumber > 0 ? `#${this.roundNumber + 1}` : "الآن"} (${activePlayers.length} لاعبين)
            </button>
            ${
              !canStart
                ? `<span class="bs-hint">${
                    this.playMode === "wireless" && !this.wireless.active
                      ? "افتح الغرفة اللاسلكية أولاً وانتظر انضمام 3 لاعبين على الأقل."
                      : "أضف 3 لاعبين على الأقل للبدء."
                  }</span>`
                : ""
            }
          </div>
        </div>
      `;
    }

    _bindSetupEvents() {
      this.bodyEl.querySelectorAll("[data-bs-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.playMode = btn.dataset.bsMode === "wireless" ? "wireless" : "local";
          this._render();
          this._syncTV();
        });
      });

      const addInp = document.getElementById("bs-new-player-input");
      const addBtn = document.getElementById("bs-btn-add-player");
      const doAdd = () => {
        if (!addInp) return;
        const val = addInp.value.trim().slice(0, 24);
        if (!val) return;
        if (this.localNames.length >= MAX_PLAYERS) return;
        this.localNames.push(val);
        saveLocalNames(this.localNames);
        this._render();
        const nextInp = document.getElementById("bs-new-player-input");
        if (nextInp) nextInp.focus();
      };
      if (addBtn) addBtn.addEventListener("click", doAdd);
      if (addInp) {
        addInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            doAdd();
          }
        });
      }

      this.bodyEl.querySelectorAll("[data-bs-del-player]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.bsDelPlayer);
          if (this.localNames.length <= MIN_PLAYERS) return;
          this.localNames.splice(idx, 1);
          saveLocalNames(this.localNames);
          this._render();
        });
      });

      const createBtn = document.getElementById("bs-btn-create-room");
      if (createBtn) createBtn.addEventListener("click", () => this.createWirelessRoom());
      const closeRoomBtn = document.getElementById("bs-btn-close-room");
      if (closeRoomBtn) closeRoomBtn.addEventListener("click", () => this.closeWirelessRoom());
      const lockBtn = document.getElementById("bs-btn-toggle-lock");
      if (lockBtn) lockBtn.addEventListener("click", () => this.toggleWirelessLock());
      const tvQrBtn = document.getElementById("bs-btn-toggle-tv-qr");
      if (tvQrBtn) {
        tvQrBtn.addEventListener("click", () => {
          this.showQrOnTv = !this.showQrOnTv;
          this._syncTV();
          this._render();
        });
      }
      const copyUrlBtn = document.getElementById("bs-btn-copy-url");
      if (copyUrlBtn) {
        copyUrlBtn.addEventListener("click", () => {
          if (this.wireless.playerUrl) {
            navigator.clipboard?.writeText(this.wireless.playerUrl).then(() => {
              this._toast("📋 تم نسخ رابط انضمام اللاعبين", "success");
            });
          }
        });
      }
      const vipToggleBtn = document.getElementById("bs-btn-toggle-vip-enabled");
      if (vipToggleBtn) vipToggleBtn.addEventListener("click", () => this.toggleVipControlEnabled());
      const cleanTvBtn = document.getElementById("bs-btn-enter-clean-tv");
      if (cleanTvBtn) cleanTvBtn.addEventListener("click", () => this.toggleCleanTvMode(true));
      this.bodyEl.querySelectorAll("[data-bs-make-vip]").forEach((btn) => {
        btn.addEventListener("click", () => this.setVipManually(btn.dataset.bsMakeVip));
      });
      this.bodyEl.querySelectorAll("[data-bs-kick]").forEach((btn) => {
        btn.addEventListener("click", () => this.kickWirelessPlayer(btn.dataset.bsKick));
      });

      this.bodyEl.querySelectorAll("[data-bs-variant]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.gameVariant = btn.dataset.bsVariant === "undercover" ? "undercover" : "classic";
          this._render();
        });
      });

      this.bodyEl.querySelectorAll("[data-bs-outsiders]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = String(btn.dataset.bsOutsiders || "1");
          if ((val === "2" || val === "random") && this._getActivePlayersList().length < 4) return;
          this.outsiderMode = val === "2" || val === "random" ? val : "1";
          this._render();
        });
      });

      const knowBtn = document.getElementById("bs-btn-toggle-know-each-other");
      if (knowBtn) {
        knowBtn.addEventListener("click", () => {
          this.outsidersKnowEachOther = !this.outsidersKnowEachOther;
          this._render();
        });
      }

      const surpriseBtn = document.getElementById("bs-btn-toggle-surprise");
      if (surpriseBtn) {
        surpriseBtn.addEventListener("click", () => {
          this.surpriseRoundEnabled = !this.surpriseRoundEnabled;
          this._render();
        });
      }

      this.bodyEl.querySelectorAll("[data-bs-timer]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.discussionSeconds = Number(btn.dataset.bsTimer) || 0;
          this._render();
        });
      });

      this.bodyEl.querySelectorAll("[data-bs-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.selectedCategoryId = btn.dataset.bsCat || "random";
          this._render();
        });
      });

      const toggleCustomBtn = document.getElementById("bs-btn-toggle-custom");
      if (toggleCustomBtn) {
        toggleCustomBtn.addEventListener("click", () => {
          this.customPanelOpen = !this.customPanelOpen;
          this.customFeedback = "";
          this._render();
        });
      }
      const closeCustomBtn = document.getElementById("bs-btn-close-custom");
      if (closeCustomBtn) {
        closeCustomBtn.addEventListener("click", () => {
          this.customPanelOpen = false;
          this.editingCustomId = "";
          this.customFeedback = "";
          this._render();
        });
      }
      const saveCustomBtn = document.getElementById("bs-btn-save-custom");
      if (saveCustomBtn) {
        saveCustomBtn.addEventListener("click", () => {
          const bank = window.SeenJeemBaraSalfaBank;
          if (!bank) return;
          const res = bank.upsertCustomCategory({
            id: this.editingCustomId,
            icon: document.getElementById("bs-custom-icon")?.value || "✨",
            name: document.getElementById("bs-custom-name")?.value || "",
            words: document.getElementById("bs-custom-words")?.value || ""
          });
          if (!res.ok) {
            this.customFeedback = `⚠️ ${res.error}`;
            this._render();
            return;
          }
          this.editingCustomId = "";
          this.selectedCategoryId = res.category.id;
          this.customFeedback = `✅ تم حفظ الفئة «${res.category.name}» (${res.category.words.length} كلمة)!`;
          this._toast(`✨ تم حفظ الفئة «${res.category.name}»`, "success");
          this._render();
        });
      }
      const cancelEditBtn = document.getElementById("bs-btn-cancel-edit-custom");
      if (cancelEditBtn) {
        cancelEditBtn.addEventListener("click", () => {
          this.editingCustomId = "";
          this.customFeedback = "";
          this._render();
        });
      }
      this.bodyEl.querySelectorAll("[data-bs-edit-custom]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.editingCustomId = btn.dataset.bsEditCustom || "";
          this.customFeedback = "";
          this._render();
        });
      });
      this.bodyEl.querySelectorAll("[data-bs-del-custom]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.bsDelCustom;
          if (id && window.SeenJeemBaraSalfaBank) {
            window.SeenJeemBaraSalfaBank.deleteCustomCategory(id);
            if (this.selectedCategoryId === id) this.selectedCategoryId = "random";
            if (this.editingCustomId === id) this.editingCustomId = "";
            this._toast("🗑️ تم حذف الفئة الخاصة", "info");
            this._render();
          }
        });
      });

      const resetHistBtn = document.getElementById("bs-btn-reset-cat-hist");
      if (resetHistBtn) {
        resetHistBtn.addEventListener("click", () => {
          const bank = window.SeenJeemBaraSalfaBank;
          if (!bank) return;
          if (this.selectedCategoryId === "random") {
            bank.resetAllHistory();
            this._toast("🔄 تم تصفير سجل الكلمات لجميع الفئات", "info");
          } else {
            bank.resetCategoryHistory(this.selectedCategoryId);
            this._toast("🔄 تم تصفير سجل الكلمات لهذه الفئة", "info");
          }
          this._render();
        });
      }

      const startBtn = document.getElementById("bs-btn-start-round");
      if (startBtn) startBtn.addEventListener("click", () => this.startRound());
    }

    _renderRoleRevealHtml() {
      const r = this.round;
      if (this.playMode === "wireless") {
        const readySet = new Set(r.readyIds || []);
        const readyCount = readySet.size;
        const allReady = readyCount >= this.players.length;
        return `
          <div class="bs-stage-card">
            <div class="bs-stage-badge">${escapeHtml(r.category.icon)} الفئة: ${escapeHtml(r.category.name)} • الجولة #${this.roundNumber}</div>
            <h2 class="bs-stage-title">📲 تم إرسال الأدوار السرية لهواتف اللاعبين!</h2>
            <p class="bs-stage-sub">اطلب من كل لاعب فتح هاتفه وقراءة دوره سراً ثم الضغط على «جاهز ✅».</p>
            <div class="bs-progress-big">${readyCount} / ${this.players.length} جاهزين</div>
            <div class="bs-status-chips">
              ${this.players
                .map(
                  (p) =>
                    `<span class="bs-status-chip${readySet.has(p.id) ? " is-done" : ""}">${readySet.has(p.id) ? "✅" : "⏳"} ${escapeHtml(p.name)}</span>`
                )
                .join("")}
            </div>
            <div class="bs-stage-actions">
              <button type="button" id="bs-btn-start-questions" class="btn ${allReady ? "btn-primary" : "btn-amber"} btn-lg">
                ${allReady ? "🎤 الجميع جاهز — ابدأ الأسئلة ←" : "🎤 الانتقال للأسئلة الآن ←"}
              </button>
            </div>
          </div>
        `;
      }

      // الوضع المحلي (Hold-to-Reveal)
      const player = this.players[r.revealIdx];
      const isUndercover = r.gameVariant === "undercover";
      const isOutsider = r.outsiderIds.includes(player.id);
      const showClassicOutsiderWarning = !isUndercover && isOutsider;
      const shownWord =
        r.playerWordsById && Object.prototype.hasOwnProperty.call(r.playerWordsById, player.id)
          ? r.playerWordsById[player.id]
          : isOutsider
            ? null
            : r.secretWord;
      const partnerNames =
        showClassicOutsiderWarning && r.outsidersKnowEachOther
          ? r.outsiderIds.filter((oid) => oid !== player.id).map((oid) => this._findPlayerName(oid))
          : [];
      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">🔐 كشف الأدوار السرية (${r.revealIdx + 1} / ${this.players.length}) • ${escapeHtml(r.category.icon)} ${escapeHtml(r.category.name)}${isUndercover ? " • 🎭 الكلمة المزدوجة" : ""}</div>
          <h2 class="bs-stage-title">مرّر الجهاز إلى: <span class="brand-highlight">${escapeHtml(player.name)}</span></h2>
          <p class="bs-stage-sub">تأكد أن لا أحد ينظر إلى الشاشة، ثم اضغط مع الاستمرار على الزر أدناه لمعرفة ${isUndercover ? "كلمتك" : "دورك"}.</p>

          <div id="bs-local-secret-card" class="bs-secret-reveal-box${showClassicOutsiderWarning ? " is-outsider" : " is-insider"}">
            <div class="bs-secret-curtain">
              <span>🔒 ${isUndercover ? "الكلمة مخفية" : "الدور مخفي"} — اضغط مطوّلاً بالأسفل للكشف</span>
            </div>
            <div class="bs-secret-content">
              <div class="bs-secret-cat">${escapeHtml(r.category.icon)} الفئة: ${escapeHtml(r.category.name)}</div>
              ${
                showClassicOutsiderWarning
                  ? `<div class="bs-outsider-alert">🕵️ أنت برا السالفة!</div>
                     ${
                       partnerNames.length > 0
                         ? `<div class="bs-partner-box">🤝 شريكك «برا السالفة» هو: <strong>${escapeHtml(partnerNames.join("، "))}</strong></div>`
                         : ""
                     }
                     <p class="bs-outsider-tip">حاول تفهم الموضوع من أسئلة الآخرين بدون ما تنكشف!</p>`
                  : `<div class="bs-insider-label">${isUndercover ? "كلمتك السرية في هذه الجولة هي:" : "أنت داخل السالفة — الكلمة السرية هي:"}</div>
                     <div class="bs-secret-word">${escapeHtml(shownWord || r.secretWord)}</div>`
              }
            </div>
          </div>

          <button type="button" id="bs-btn-hold-reveal" class="btn btn-amber btn-lg bs-hold-btn">
            👁️ اضغط مطوّلاً لكشف ${isUndercover ? "كلمتك" : "دورك"} (Hold-to-Reveal)
          </button>

          <div class="bs-stage-actions">
            <button type="button" id="bs-btn-next-reveal" class="btn btn-primary btn-lg" ${!r.peekedCurrent ? "disabled" : ""}>
              ${r.revealIdx + 1 >= this.players.length ? "✅ أخفيت دوري — ابدأ النقاش والأسئلة ←" : "✅ أخفيت دوري — اللاعب التالي ←"}
            </button>
          </div>
        </div>
      `;
    }

    _bindRoleRevealEvents() {
      const startQ = document.getElementById("bs-btn-start-questions");
      if (startQ) startQ.addEventListener("click", () => this.enterQuestionsPhase());

      const holdBtn = document.getElementById("bs-btn-hold-reveal");
      if (holdBtn) {
        const startHold = (e) => {
          if (e.type === "mousedown" && e.button !== 0) return;
          if (e.cancelable) e.preventDefault();
          this._setHoldReveal(true);
        };
        const stopHold = () => this._setHoldReveal(false);
        holdBtn.addEventListener("pointerdown", startHold);
        holdBtn.addEventListener("pointerup", stopHold);
        holdBtn.addEventListener("pointerleave", stopHold);
        holdBtn.addEventListener("pointercancel", stopHold);
        holdBtn.addEventListener("mousedown", startHold);
        holdBtn.addEventListener("mouseup", stopHold);
        holdBtn.addEventListener("touchstart", startHold, { passive: false });
        holdBtn.addEventListener("touchend", stopHold);
        holdBtn.addEventListener("contextmenu", (e) => e.preventDefault());
      }

      const nextBtn = document.getElementById("bs-btn-next-reveal");
      if (nextBtn) nextBtn.addEventListener("click", () => this.advanceLocalRoleReveal());
    }

    _renderQuestionsHtml() {
      const r = this.round;
      const pair = r.pairs[r.pairIndex];
      const isLast = r.pairIndex + 1 >= r.pairs.length;
      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">${escapeHtml(r.category.icon)} ${escapeHtml(r.category.name)} • جولة الأسئلة #${r.questionCycle} (${r.pairIndex + 1} / ${r.pairs.length})</div>
          <h2 class="bs-stage-title">🎤 وقت الأسئلة الذكية</h2>

          <div class="bs-pair-hero">
            <div class="bs-pair-player is-asker">
              <span class="bs-pair-role">السائل</span>
              <strong>${escapeHtml(pair.askerName)}</strong>
            </div>
            <div class="bs-pair-arrow" aria-hidden="true">⬅️ يسأل ⬅️</div>
            <div class="bs-pair-player is-target">
              <span class="bs-pair-role">المُجاب</span>
              <strong>${escapeHtml(pair.targetName)}</strong>
            </div>
          </div>

          <p class="bs-stage-sub">اسأل سؤالاً ذكياً يكشف اللي «برا السالفة» بدون ما تعطي الكلمة مباشرة!</p>

          <div class="bs-stage-actions">
            <button type="button" id="bs-btn-prev-q" class="btn btn-secondary btn-sm" ${r.pairIndex === 0 ? "disabled" : ""}>→ السؤال السابق</button>
            <button type="button" id="bs-btn-next-q" class="btn btn-primary btn-lg">
              ${isLast ? "💬 الانتقال للنقاش والاتهام ←" : "السؤال التالي ←"}
            </button>
          </div>
          <div class="bs-stage-sub-actions">
            <button type="button" id="bs-btn-extra-q-cycle" class="btn btn-gold-outline btn-xs">🔄 جولة أسئلة إضافية</button>
            <button type="button" id="bs-btn-skip-disc" class="btn btn-ghost btn-xs">⏭️ تخطي إلى النقاش</button>
          </div>
        </div>
      `;
    }

    _bindQuestionsEvents() {
      const prev = document.getElementById("bs-btn-prev-q");
      if (prev) prev.addEventListener("click", () => this.stepQuestionPair(-1));
      const next = document.getElementById("bs-btn-next-q");
      if (next) next.addEventListener("click", () => this.stepQuestionPair(1));
      const extra = document.getElementById("bs-btn-extra-q-cycle");
      if (extra) extra.addEventListener("click", () => this.startSecondQuestionCycle());
      const skip = document.getElementById("bs-btn-skip-disc");
      if (skip) skip.addEventListener("click", () => this.enterDiscussionPhase());
    }

    _renderDiscussionHtml() {
      const r = this.round;
      const isUnlimited = this.discussionSeconds === 0;
      const pair = r.pairs && r.pairs[r.pairIndex] ? r.pairs[r.pairIndex] : null;
      const isLastPair = r.pairs ? r.pairIndex + 1 >= r.pairs.length : true;
      const outsiderBadgeText =
        r.surpriseRoundEnabled
          ? "🎲 جولة مفاجأة مفعّلة"
          : r.outsiderMode === "random"
            ? "🎲 1–2 برا السالفة"
            : r.outsiderIds.length === 2
              ? "🕵️🕵️ 2 برا السالفة"
              : "🕵️ 1 برا السالفة";

      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">${escapeHtml(r.category.icon)} الفئة: ${escapeHtml(r.category.name)} • ${r.gameVariant === "undercover" ? "🎭 الكلمة المزدوجة" : "🕵️ كلاسيكي"} • ${outsiderBadgeText}</div>
          <h2 class="bs-stage-title">💬 شاشة النقاش ومنظّم الأسئلة</h2>
          <p class="bs-stage-sub">استخدم منظّم الأسئلة لضمان مشاركة الجميع بأسئلة ذكية قبل فتح التصويت السري!</p>

          <div class="bs-discussion-split">
            <!-- 1) منظّم الأسئلة المتوازن -->
            ${
              pair
                ? `<div class="bs-organizer-card">
                    <div class="bs-organizer-head">
                      <span>🎤 منظّم الأسئلة (دورة #${r.questionCycle})</span>
                      <span class="bs-organizer-progress">السؤال ${r.pairIndex + 1} من ${r.pairs.length}</span>
                    </div>
                    <div class="bs-pair-hero">
                      <div class="bs-pair-player is-asker">
                        <span class="bs-pair-role">السائل</span>
                        <strong>${escapeHtml(pair.askerName)}</strong>
                      </div>
                      <div class="bs-pair-arrow" aria-hidden="true">⬅️ يسأل ⬅️</div>
                      <div class="bs-pair-player is-target">
                        <span class="bs-pair-role">المُجاب</span>
                        <strong>${escapeHtml(pair.targetName)}</strong>
                      </div>
                    </div>
                    <div class="bs-organizer-actions">
                      <button type="button" id="bs-btn-disc-prev-q" class="btn btn-secondary btn-xs" ${r.pairIndex === 0 ? "disabled" : ""}>→ السابق</button>
                      <button type="button" id="bs-btn-disc-next-q" class="btn btn-primary btn-sm">
                        ${isLastPair ? "🔄 دورة أسئلة جديدة ←" : "السؤال التالي ←"}
                      </button>
                      <button type="button" id="bs-btn-disc-extra-q" class="btn btn-gold-outline btn-xs">🔀 خلط أزواج جديدة</button>
                    </div>
                  </div>`
                : ""
            }

            <!-- 2) مؤقت النقاش الاختياري -->
            <div class="bs-disc-timer-box">
              <div class="bs-organizer-head">
                <span>⏱️ مؤقت النقاش</span>
                <span class="bs-organizer-progress">${isUnlimited ? "مفتوح" : this.timerStatus === "finished" ? "⏰ انتهى الوقت" : this.timerRunning ? "جارٍ العد" : "متوقف مؤقتاً"}</span>
              </div>
              <div id="bs-disc-timer-num" class="bs-disc-timer-num${!isUnlimited && this.timerRemaining <= 10 ? " danger" : ""}">
                ${isUnlimited ? "∞" : formatTime(this.timerRemaining)}
              </div>
              ${
                !isUnlimited
                  ? `<div class="bs-timer-btns">
                      <button type="button" id="bs-btn-disc-toggle" class="btn btn-secondary btn-xs">${this.timerRunning ? "⏸️ إيقاف مؤقت" : "▶️ استئناف"}</button>
                      <button type="button" id="bs-btn-disc-reset" class="btn btn-ghost btn-xs">🔄 إعادة المؤقت</button>
                    </div>`
                  : `<span class="bs-hint">نقاش مفتوح بدون مؤقت</span>`
              }
            </div>
          </div>

          <div class="bs-stage-actions">
            <button type="button" id="bs-btn-go-voting" class="btn btn-amber btn-lg">🗳️ الانتقال للتصويت السري ←</button>
          </div>
        </div>
      `;
    }

    _bindDiscussionEvents() {
      const prevQ = document.getElementById("bs-btn-disc-prev-q");
      if (prevQ) prevQ.addEventListener("click", () => this.stepQuestionPair(-1));
      const nextQ = document.getElementById("bs-btn-disc-next-q");
      if (nextQ) nextQ.addEventListener("click", () => this.stepQuestionPair(1));
      const extraQ = document.getElementById("bs-btn-disc-extra-q");
      if (extraQ) extraQ.addEventListener("click", () => this.startSecondQuestionCycle());
      const tgl = document.getElementById("bs-btn-disc-toggle");
      if (tgl) tgl.addEventListener("click", () => this.toggleDiscussionTimer());
      const rst = document.getElementById("bs-btn-disc-reset");
      if (rst) rst.addEventListener("click", () => this.resetDiscussionTimer());
      const goVote = document.getElementById("bs-btn-go-voting");
      if (goVote) goVote.addEventListener("click", () => this.enterVotingPhase());
    }

    _renderVotingHtml() {
      const r = this.round;
      if (this.playMode === "wireless") {
        const votedSet = new Set(Object.keys(r.votes || {}));
        const allVoted = votedSet.size >= this.players.length;
        return `
          <div class="bs-stage-card">
            <div class="bs-stage-badge">🗳️ التصويت السري عبر الهواتف</div>
            <h2 class="bs-stage-title">صوّتوا الآن على المشتبه به!</h2>
            <p class="bs-stage-sub">الاختيارات سرية تماماً ولن تظهر إلا بعد إغلاق التصويت.</p>
            <div class="bs-progress-big">${votedSet.size} / ${this.players.length} صوّتوا</div>
            <div class="bs-status-chips">
              ${this.players
                .map(
                  (p) =>
                    `<span class="bs-status-chip${votedSet.has(p.id) ? " is-done" : ""}">${votedSet.has(p.id) ? "✅" : "⏳"} ${escapeHtml(p.name)}</span>`
                )
                .join("")}
            </div>
            <div class="bs-stage-actions">
              <button type="button" id="bs-btn-close-voting" class="btn ${allVoted ? "btn-primary" : "btn-amber"} btn-lg">
                🥁 إغلاق التصويت وكشف النتائج ←
              </button>
            </div>
          </div>
        `;
      }

      const voter = this.players[r.voteIdx];
      const candidates = this.players.filter((p) => p.id !== voter.id);
      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">🗳️ التصويت السري (${r.voteIdx + 1} / ${this.players.length})</div>
          <h2 class="bs-stage-title">دور التصويت: <span class="brand-highlight">${escapeHtml(voter.name)}</span></h2>
          ${
            !r.voterReadyToPick
              ? `
                <p class="bs-stage-sub">مرّر الجهاز إلى <strong>${escapeHtml(voter.name)}</strong> ليختار سراً من يعتقد أنه «برا السالفة».</p>
                <div class="bs-stage-actions">
                  <button type="button" id="bs-btn-show-vote-list" class="btn btn-primary btn-lg">🗳️ أنا ${escapeHtml(voter.name)} — اعرض الأسماء للتصويت</button>
                </div>
              `
              : `
                <p class="bs-stage-sub">اختر الشخص الذي تشك أنه «برا السالفة» (ممنوع التصويت لنفسك):</p>
                <div class="bs-vote-grid">
                  ${candidates
                    .map(
                      (c) => `
                    <button type="button" class="btn btn-secondary bs-vote-btn" data-bs-vote-target="${escapeHtml(c.id)}">
                      🕵️ ${escapeHtml(c.name)}
                    </button>
                  `
                    )
                    .join("")}
                </div>
              `
          }
        </div>
      `;
    }

    _bindVotingEvents() {
      const closeV = document.getElementById("bs-btn-close-voting");
      if (closeV) closeV.addEventListener("click", () => this.enterOutsiderRevealPhase());

      const showList = document.getElementById("bs-btn-show-vote-list");
      if (showList) {
        showList.addEventListener("click", () => {
          if (this.round) {
            this.round.voterReadyToPick = true;
            this._render();
          }
        });
      }

      this.bodyEl.querySelectorAll("[data-bs-vote-target]").forEach((btn) => {
        btn.addEventListener("click", () => this.recordLocalVote(btn.dataset.bsVoteTarget));
      });
    }

    _renderOutsiderRevealHtml() {
      const r = this.round;
      const outsiderNames = r.outsiderIds.map((id) => this._findPlayerName(id));
      const topNames = (r.topVotedIds || []).map((id) => `${this._findPlayerName(id)} (${r.voteCounts[id]} صوت)`);
      const canRunGuess = this._shouldRunGuessPhase();

      let revealEyebrow = outsiderNames.length > 1 ? "🕵️🕵️ اللي «برا السالفة» هم:" : "🕵️ اللي «برا السالفة» الحقيقي هو:";
      let revealMain = outsiderNames.join("  و  ");
      let catchSummaryHtml = "";

      if (r.surpriseType === "all_outsiders") {
        revealEyebrow = "🎉 مفاجأة الجولة!";
        revealMain = "الجميع كانوا «برا السالفة»!";
        catchSummaryHtml = `<div class="bs-catch-summary is-one">🤯 خدعة جولة المفاجأة! لم يكن هناك أحد يعرف الكلمة الأصلية!</div>`;
      } else if (r.surpriseType === "no_outsiders") {
        revealEyebrow = "🎉 مفاجأة الجولة!";
        revealMain = "لا أحد «برا السالفة» — الجميع داخل السالفة!";
        catchSummaryHtml = `<div class="bs-catch-summary is-both">😂 خدعة جولة المفاجأة! كنتم تتهمون بعضكم والجميع يملك نفس الكلمة!</div>`;
      } else {
        const caughtIds = r.outsiderIds.filter((oid) => this._isOutsiderCaughtByMajority(oid));
        if (r.outsiderIds.length === 1) {
          catchSummaryHtml =
            caughtIds.length === 1
              ? `<div class="bs-catch-summary is-both">🎯 أحسنتم! حصل «${escapeHtml(outsiderNames[0])}» على أغلبية الأصوات وتم كشفه!</div>`
              : `<div class="bs-catch-summary is-none">😈 أفلت «${escapeHtml(outsiderNames[0])}» من أغلبية الأصوات وحصد +100 نقطة!</div>`;
        } else if (r.outsiderIds.length === 2) {
          if (caughtIds.length === 2) {
            catchSummaryHtml = `<div class="bs-catch-summary is-both">🎯 برافو! نجحت الأغلبية في كشف المتسلّلين الاثنين معاً!</div>`;
          } else if (caughtIds.length === 1) {
            catchSummaryHtml = `<div class="bs-catch-summary is-one">🔎 تم كشف متسلّل واحد بالأغلبية (${escapeHtml(this._findPlayerName(caughtIds[0]))}) بينما أفلت الآخر (+100)!</div>`;
          } else {
            catchSummaryHtml = `<div class="bs-catch-summary is-none">😈 أفلت المتسلّلان الاثنان من أغلبية الأصوات (+100 لكل منهما)!</div>`;
          }
        }
      }

      const undercoverRevealBox =
        r.gameVariant === "undercover" && !r.surpriseType
          ? `<div class="bs-undercover-words-box">
              <div class="bs-uc-word-pill is-main"><span>الكلمة الأصلية (الأغلبية)</span><strong>${escapeHtml(r.secretWord)}</strong></div>
              <div class="bs-uc-word-pill is-decoy"><span>الكلمة المزدوجة (برا السالفة)</span><strong>${escapeHtml(r.undercoverWord || "")}</strong></div>
            </div>`
          : "";

      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">🥁 نتائج التصويت وكشف الحقيقة</div>
          <div class="bs-outsider-reveal-banner">
            <div class="bs-reveal-eyebrow">${revealEyebrow}</div>
            <div class="bs-reveal-names">${escapeHtml(revealMain)}</div>
          </div>

          ${undercoverRevealBox}
          ${catchSummaryHtml}

          ${
            topNames.length > 0
              ? `<div class="bs-top-voted-pill">🎯 الأكثر حصولاً على الأصوات: <strong>${escapeHtml(topNames.join(" • "))}</strong></div>`
              : ""
          }

          <div class="bs-votes-table">
            ${(r.voteBreakdown || [])
              .map((v) => {
                const voterIsOutsider = r.outsiderIds.includes(v.voterId);
                const isHit = !r.surpriseType && !voterIsOutsider && v.targetId && r.outsiderIds.includes(v.targetId);
                return `
                  <div class="bs-vote-row${isHit ? " is-hit" : ""}">
                    <strong>${escapeHtml(v.voterName)}</strong>
                    <span class="bs-vote-arrow">⬅️ صوّت على ⬅️</span>
                    <span class="bs-vote-target">${escapeHtml(v.targetName)} ${isHit ? "✅ (+100)" : ""}</span>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="bs-stage-actions">
            <button type="button" id="bs-btn-go-guess" class="btn btn-amber btn-lg">
              ${
                canRunGuess
                  ? "🎲 الفرصة الأخيرة لتخمين الكلمة (8 خيارات) ←"
                  : "🏆 عرض النتائج ولوحة النقاط ←"
              }
            </button>
          </div>
        </div>
      `;
    }

    _bindOutsiderRevealEvents() {
      const btn = document.getElementById("bs-btn-go-guess");
      if (btn) {
        btn.addEventListener("click", () => {
          if (this._shouldRunGuessPhase()) this.enterOutsiderGuessPhase();
          else this.finalizeRoundResults();
        });
      }
    }

    _renderOutsiderGuessHtml() {
      const r = this.round;
      if (this.playMode === "wireless") {
        const waitingNames = r.outsiderIds
          .filter((oid) => !r.outsiderGuesses[oid])
          .map((oid) => this._findPlayerName(oid));
        return `
          <div class="bs-stage-card">
            <div class="bs-stage-badge">🎯 الفرصة الأخيرة لتخمين الكلمة • ${escapeHtml(r.category.icon)} ${escapeHtml(r.category.name)}</div>
            <h2 class="bs-stage-title">⏳ بانتظار تخمين: ${escapeHtml(waitingNames.join(" و ") || "الجميع خمّن!")}</h2>
            <p class="bs-stage-sub">ظهرت الخيارات الـ 8 على هاتف ${r.outsiderIds.length > 1 ? "كل متسلّل" : "اللي «برا السالفة»"} لاختيار الكلمة السرية (+100 نقطة لكل متسلّل يصيبها).</p>
            <div class="bs-choices-grid is-readonly">
              ${r.guessChoices.map((w) => `<div class="bs-choice-pill">${escapeHtml(w)}</div>`).join("")}
            </div>
            <div class="bs-stage-actions">
              <button type="button" id="bs-btn-force-results" class="btn btn-primary btn-sm">🏆 إظهار نتائج الجولة الآن</button>
            </div>
          </div>
        `;
      }

      const currentOid = r.outsiderIds[r.guessOutsiderIdx];
      const currentName = this._findPlayerName(currentOid);
      const needsPrivacyShield = r.outsiderIds.length > 1 && !r.guessReadyToPick;
      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">🎯 الفرصة الأخيرة (${r.guessOutsiderIdx + 1} / ${r.outsiderIds.length}) • ${escapeHtml(r.category.icon)} ${escapeHtml(r.category.name)}</div>
          <h2 class="bs-stage-title">يا <span class="brand-highlight">${escapeHtml(currentName)}</span> — شو كانت الكلمة السرية؟</h2>
          ${
            needsPrivacyShield
              ? `
                <p class="bs-stage-sub">مرّر الجهاز إلى <strong>${escapeHtml(currentName)}</strong> ليختار تخمينه سراً دون أن يرى شريكه اختياره.</p>
                <div class="bs-stage-actions">
                  <button type="button" id="bs-btn-show-guess-choices" class="btn btn-primary btn-lg">
                    🔒 أنا ${escapeHtml(currentName)} — اعرض الخيارات الـ 8
                  </button>
                </div>
              `
              : `
                <p class="bs-stage-sub">اختر كلمة واحدة من بين الـ 8 خيارات أدناه لتربح +100 نقطة:</p>
                <div class="bs-choices-grid">
                  ${r.guessChoices
                    .map(
                      (w) => `
                    <button type="button" class="btn btn-secondary bs-choice-btn" data-bs-guess-word="${escapeHtml(w)}">
                      ${escapeHtml(w)}
                    </button>
                  `
                    )
                    .join("")}
                </div>
              `
          }
        </div>
      `;
    }

    _bindOutsiderGuessEvents() {
      const forceBtn = document.getElementById("bs-btn-force-results");
      if (forceBtn) forceBtn.addEventListener("click", () => this.finalizeRoundResults());
      const showGuessBtn = document.getElementById("bs-btn-show-guess-choices");
      if (showGuessBtn) {
        showGuessBtn.addEventListener("click", () => {
          if (this.round) {
            this.round.guessReadyToPick = true;
            this._render();
          }
        });
      }
      this.bodyEl.querySelectorAll("[data-bs-guess-word]").forEach((btn) => {
        btn.addEventListener("click", () => this.recordLocalOutsiderGuess(btn.dataset.bsGuessWord));
      });
    }

    _renderResultsHtml() {
      const r = this.round;
      const standings = this._getStandingsList();
      const surpriseNote =
        r.surpriseType === "all_outsiders"
          ? `<div class="bs-catch-summary is-one">🎲 جولة مفاجأة: الجميع كانوا «برا السالفة»!</div>`
          : r.surpriseType === "no_outsiders"
            ? `<div class="bs-catch-summary is-both">🎲 جولة مفاجأة: لا أحد كان «برا السالفة»!</div>`
            : "";
      return `
        <div class="bs-stage-card">
          <div class="bs-stage-badge">🏆 نتائج الجولة #${this.roundNumber} • ${escapeHtml(r.category.icon)} ${escapeHtml(r.category.name)}${r.gameVariant === "undercover" ? " • 🎭 الكلمة المزدوجة" : ""}</div>

          ${surpriseNote}

          <div class="bs-secret-reveal-final">
            <span>${r.gameVariant === "undercover" ? "الكلمة الأصلية كانت:" : "الكلمة السرية كانت:"}</span>
            <strong>${escapeHtml(r.secretWord)}</strong>
            ${
              r.gameVariant === "undercover" && r.undercoverWord && !r.surpriseType
                ? `<div class="bs-secret-undercover-sub">الكلمة المزدوجة لـ «برا السالفة»: <strong>${escapeHtml(r.undercoverWord)}</strong></div>`
                : ""
            }
          </div>

          <div class="bs-results-columns">
            <div class="bs-res-box">
              <h3>📊 نقاط هذه الجولة</h3>
              <div class="bs-res-list">
                ${(r.roundScores || [])
                  .map(
                    (s) => `
                  <div class="bs-res-row${s.delta > 0 ? " is-win" : ""}">
                    <div>
                      <strong>${escapeHtml(s.name)}</strong> ${s.isOutsider ? `<span class="bs-role-tag">🕵️ برا السالفة</span>` : ""}
                      <div class="bs-res-reason">${escapeHtml(s.reason)}</div>
                    </div>
                    <strong class="bs-res-delta">${s.delta > 0 ? `+${s.delta}` : "0"}</strong>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>

            <div class="bs-res-box">
              <h3>🥇 الترتيب التراكمي للجلسة</h3>
              <div class="bs-res-list">
                ${standings
                  .map(
                    (p, idx) => `
                  <div class="bs-res-row${idx === 0 ? " is-leader" : ""}">
                    <div>
                      <strong>${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`} ${escapeHtml(p.name)}</strong>
                    </div>
                    <strong class="bs-res-total">${p.score} نقطة</strong>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div class="bs-stage-actions">
            <button type="button" id="bs-btn-next-round" class="btn btn-primary btn-lg">🔄 جولة جديدة (نفس اللاعبين)</button>
            <button type="button" id="bs-btn-result-card" class="btn btn-amber btn-sm">📸 حفظ / مشاركة بطاقة النتيجة</button>
            <button type="button" id="bs-btn-change-cat" class="btn btn-gold-outline btn-sm">🎯 تغيير الفئة</button>
            <button type="button" id="bs-btn-finish-game" class="btn btn-danger-outline btn-sm">🏠 إنهاء اللعبة والعودة للرئيسية</button>
          </div>
        </div>
      `;
    }

    openBaraResultCard() {
      const standings = this._getStandingsList();
      const statsList = standings.map((p) => {
        const st = this.sessionStatsById[p.id] || {
          insiderRounds: 0,
          correctVotes: 0,
          outsiderRounds: 0,
          correctGuesses: 0
        };
        return {
          name: p.name,
          score: p.score,
          insiderRounds: st.insiderRounds,
          correctVotes: st.correctVotes,
          outsiderRounds: st.outsiderRounds,
          correctGuesses: st.correctGuesses
        };
      });
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openBaraResultCard === "function") {
        window.SeenJeemHostBridge.openBaraResultCard({
          roundsCount: this.roundNumber,
          players: statsList,
          timestamp: Date.now()
        });
      }
    }

    _bindResultsEvents() {
      const nextBtn = document.getElementById("bs-btn-next-round");
      if (nextBtn) nextBtn.addEventListener("click", () => this.startRound());
      const cardBtn = document.getElementById("bs-btn-result-card");
      if (cardBtn) cardBtn.addEventListener("click", () => this.openBaraResultCard());
      const changeCatBtn = document.getElementById("bs-btn-change-cat");
      if (changeCatBtn) changeCatBtn.addEventListener("click", () => this.returnToCategorySelect());
      const finishBtn = document.getElementById("bs-btn-finish-game");
      if (finishBtn) {
        finishBtn.addEventListener("click", async () => {
          if (this.wireless.active) await this.closeWirelessRoom();
          this.roundNumber = 0;
          this.scoresById = {};
          this.sessionStatsById = {};
          this.sessionId = `bs_sess_${Date.now().toString(36)}`;
          this.phase = "setup";
          this.round = null;
          this.close();
        });
      }
    }
  }

  window.SeenJeemBaraSalfa = new BaraSalfaController();
})();
