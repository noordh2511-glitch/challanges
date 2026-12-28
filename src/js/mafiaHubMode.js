/**
 * المتحكم الموحّد للعبة «المافيا» من الشاشة الرئيسية (#btn-launch-mafia)
 * -------------------------------------------------------------------------
 * يعتمد على محرك «تعليلة TV» ومحاكي التلفزيون كمصدر واحد للحقيقة (Single Source of Truth):
 * - TaaleelahTvRoomSync (غرفة tvRooms/{code} جاهزة ومضبوطة تلقائياً على mafia)
 * - TaaleelahTvPartyGames (الأدوار الخمسة: مافيا، مُسكّت، طبيب، محقق، مواطن + الليلة الأولى بلا إقصاء
 *   + تسلسل أدوار الليل التلقائي + كشف الصباح + الدفاع وإعادة التصويت + شروط الفوز)
 * - TaaleelahTvAudio (الراوي الصوتي الآلي MP3 مع الطابور غير القاطع والمؤثرات)
 * - هواتف اللاعبين تنضم مباشرة إلى ?mode=tv-join&room=CODE بنفس واجهة المحاكي 100% وعزل الأسرار Zero-Leak
 * - حفظ نتيجة الجلسة عند الفوز في أرشيف «قاعة الشرف» (hof-mafia)
 */
(function () {
  "use strict";

  const MAFIA_CARDS_MANIFEST = Object.freeze({
    mafia: {
      id: "mafia",
      file: "/assets/images/party-cards/mafia.webp",
      width: 640,
      height: 960,
      titleAr: "المافيا",
      icon: "🕵️",
      team: "mafia",
      accentColor: "#ef4444",
      glowColor: "rgba(239, 68, 68, 0.55)",
      description: "تعاون سراً مع زملائك لاختيار ضحية كل ليلة (ابتداءً من الليلة الثانية) دون أن يكشفك المواطنون."
    },
    silencer: {
      id: "silencer",
      file: "/assets/images/party-cards/silencer.webp",
      width: 640,
      height: 960,
      titleAr: "المُسكّت",
      icon: "🤐",
      team: "mafia",
      accentColor: "#a855f7",
      glowColor: "rgba(168, 85, 247, 0.55)",
      description: "عضو في فريق المافيا! يختار كل ليلة لاعباً لتسكيته ومنعه من الكلام طوال النهار التالي."
    },
    doctor: {
      id: "doctor",
      file: "/assets/images/party-cards/doctor.webp",
      width: 640,
      height: 960,
      titleAr: "الطبيب",
      icon: "🩺",
      team: "citizens",
      accentColor: "#10b981",
      glowColor: "rgba(16, 185, 129, 0.55)",
      description: "يختار كل ليلة لاعباً لحمايته سراً من محاولة إقصاء المافيا."
    },
    detective: {
      id: "detective",
      file: "/assets/images/party-cards/detective.webp",
      width: 640,
      height: 960,
      titleAr: "المحقق",
      icon: "🔍",
      team: "citizens",
      accentColor: "#38bdf8",
      glowColor: "rgba(56, 189, 248, 0.55)",
      description: "يفحص لاعباً واحداً كل ليلة لتصله الحقيقة فوراً على جواله فقط (مافيا أو بريء)."
    },
    citizen: {
      id: "citizen",
      file: "/assets/images/party-cards/citizen.webp",
      width: 640,
      height: 960,
      titleAr: "المواطن",
      icon: "🏘️",
      team: "citizens",
      accentColor: "#f59e0b",
      glowColor: "rgba(245, 158, 11, 0.50)",
      description: "يراقب النقاشات، يكتشف أفراد المافيا والمُسكّت، ويصوّت لإقصائهم لحماية المدينة."
    },
    narrator: {
      id: "narrator",
      file: "/assets/images/party-cards/narrator.webp",
      width: 640,
      height: 960,
      titleAr: "الراوي",
      icon: "🎙️",
      team: "narrator",
      accentColor: "#d4af37",
      glowColor: "rgba(212, 175, 55, 0.60)",
      description: "يدير الليل والنهار والتصويت والدفاع صوتياً بتسلسل تلقائي دون كشف أي دور سري."
    }
  });

  const ROLE_SHOWCASE_ORDER = ["mafia", "silencer", "doctor", "detective", "citizen"];

  let _cardsPreloaded = false;
  function preloadMafiaCardsOnce() {
    if (_cardsPreloaded || typeof Image === "undefined") return;
    _cardsPreloaded = true;
    Object.keys(MAFIA_CARDS_MANIFEST).forEach((k) => {
      const m = MAFIA_CARDS_MANIFEST[k];
      if (!m || !m.file) return;
      try {
        const img = new Image();
        img.decoding = "async";
        img.src = m.file;
      } catch (_e) {}
    });
  }

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function mhIcon(name, cls = "") {
    if (
      typeof window !== "undefined" &&
      window.TaaleelahIcons &&
      typeof window.TaaleelahIcons.getIcon === "function"
    ) {
      const svg = window.TaaleelahIcons.getIcon(name, cls);
      if (svg) return svg;
    }
    return "";
  }

  function formatClock(secs) {
    const s = Math.max(0, Math.floor(Number(secs) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function resolveRoleKey(role, label) {
    const raw = String(role || "").trim().toLowerCase();
    if (MAFIA_CARDS_MANIFEST[raw]) return raw;
    const lbl = String(label || "").trim();
    if (/مسك[ّت]|المُسكّت|المسكت/.test(lbl)) return "silencer";
    if (/مافيا/.test(lbl)) return "mafia";
    if (/طبيب/.test(lbl)) return "doctor";
    if (/محقق/.test(lbl)) return "detective";
    if (/راوي/.test(lbl)) return "narrator";
    return "citizen";
  }

  function resolveMafiaNarratorCueKey(pub) {
    if (!pub || pub.gameType !== "mafia") return null;
    if (pub.narratorCueKey) return String(pub.narratorCueKey);
    const roundNum = Number(pub.roundNumber || pub.nightNumber) || 1;
    const phase = pub.phase;
    if (phase === "night") {
      const step = pub.nightStep;
      const stage = pub.nightStepStage || "active";
      if (step === "night_intro") return "night_intro";
      if (step === "mafia_turn") {
        return stage === "closing"
          ? roundNum === 1
            ? "mafia_done_r1"
            : "mafia_done"
          : roundNum === 1
            ? "mafia_wake_r1"
            : "mafia_wake";
      }
      if (step === "silencer_turn") return stage === "closing" ? "silencer_done" : "silencer_wake";
      if (step === "doctor_turn") return stage === "closing" ? "doctor_done" : "doctor_wake";
      if (step === "detective_turn") return stage === "closing" ? "detective_done" : "detective_wake";
      if (step === "night_awaiting_host") return "night_awaiting_host";
      return null;
    }
    if (phase === "day_reveal") {
      if (roundNum === 1) return "morning_peaceful_r1";
      const out = pub.revealBanner && pub.revealBanner.outcome;
      if (out === "saved") return "morning_saved";
      if (out === "eliminated") return "morning_eliminated";
      return null;
    }
    if (phase === "day_defense") return "day_defense";
    if (phase === "day_voting" && Number(pub.revoteCount) > 0) return "revote_start";
    return null;
  }

  class UnifiedMafiaHubController {
    constructor() {
      this.modal = null;
      this.body = null;
      this._initialized = false;
      this.isOpenFlag = false;
      this._isOpen = false;
      this.cleanTvMode = false;

      // حالة غرفة tvRooms/{code} الموحّدة
      this.roomCode = "";
      this.joinUrl = "";
      this.tvUrl = "";
      this.transport = "firebase";
      this.connected = false;
      this.loadingRoom = false;
      this.roomError = "";
      this.room = null;

      // إعدادات المافيا المطابقة تماماً لمحاكي التلفزيون (tvRoomJoinView.js)
      this.mafiaCount = 1;
      this.mafiaSilencerEnabled = null; // null = تفعيل تلقائي عند 5 لاعبين فأكثر
      this.mafiaDoctorEnabled = true;
      this.mafiaDetectiveEnabled = true;
      this.mafiaNightSec = 35;
      this.mafiaDiscussionSec = 90;
      this.mafiaDefenseSec = 45;
      this.rulesGuideOpen = false;
      this.busyAction = false;
      this._editingSpeechPlayer = "";
      this._lastVoiceCount = -1;

      // الصوت والمؤقتات وحفظ التمرير والأرشيف
      this._lastRenderedPhase = null;
      this._lastSfxTs = 0;
      this._lastNarratorKey = "";
      this._recordedRoundId = "";
      this._audioStateUnsub = null;
      this._countdownInterval = null;
      this._lastTimerRem = null;
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";
    }

    init() {
      if (this._initialized) return;
      this.modal = document.getElementById("mafia-modal");
      this.body = document.getElementById("mafia-body");
      if (!this.modal || !this.body) return;
      this._initialized = true;

      const btnClose = document.getElementById("btn-close-mafia");
      const btnOpenTv = document.getElementById("btn-mafia-open-tv");
      const btnCastTv = document.getElementById("btn-mafia-cast-tv");
      const btnCleanTv = document.getElementById("btn-mafia-clean-tv");
      const btnExitClean = document.getElementById("btn-mafia-exit-clean-tv");

      if (btnClose) btnClose.addEventListener("click", () => this.close());
      if (btnOpenTv) {
        btnOpenTv.addEventListener("click", () => this.openTvDisplayForRoom());
      }
      if (btnCastTv) {
        btnCastTv.addEventListener("click", (e) => {
          if (this.roomCode && this.tvUrl) {
            e.preventDefault();
            e.stopPropagation();
            this.openTvDisplayForRoom();
          }
        });
      }
      if (btnCleanTv) btnCleanTv.addEventListener("click", () => this.setCleanTvMode(!this.cleanTvMode));
      if (btnExitClean) btnExitClean.addEventListener("click", () => this.setCleanTvMode(false));

      this.modal.addEventListener("click", (e) => {
        if (e.target === this.modal && !this.cleanTvMode) {
          this.close();
        }
      });

      this.body.addEventListener("click", (e) => this._handleBodyClick(e));
      this.body.addEventListener("change", (e) => this._handleBodyChange(e));
      this.body.addEventListener("keydown", (e) => this._handleBodyKeydown(e));
    }

    isOpen() {
      return Boolean(this.isOpenFlag);
    }

    async open() {
      if (!this.modal) this.init();
      if (!this.modal) return;

      this.isOpenFlag = true;
      this._isOpen = true;
      this._lastRenderedPhase = null;
      this.roomError = "";
      this.modal.classList.add("open");
      this.modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";

      preloadMafiaCardsOnce();
      if (window.TaaleelahTvAudio) {
        if (typeof window.TaaleelahTvAudio.unlockAudio === "function") {
          window.TaaleelahTvAudio.unlockAudio();
        }
        if (typeof window.TaaleelahTvAudio.preloadMafiaNarratorAudio === "function") {
          window.TaaleelahTvAudio.preloadMafiaNarratorAudio();
        }
        if (typeof window.TaaleelahTvAudio.onStateChange === "function" && !this._audioStateUnsub) {
          this._audioStateUnsub = window.TaaleelahTvAudio.onStateChange((st) => {
            if (!this.isOpenFlag) return;
            const wave = document.getElementById("mh-narrator-wave");
            if (wave && st) wave.classList.toggle("is-speaking", Boolean(st.speaking));
            const card = document.getElementById("mh-night-character-card");
            if (card && st) card.classList.toggle("is-narrator-speaking", Boolean(st.speaking));
            // تحديث قائمة الأصوات العربية تلقائياً فور تحميلها من المتصفح في اللوبي
            if (this._lastRenderedPhase === "lobby" && !this._editingSpeechPlayer) {
              const voicesCount =
                typeof window.TaaleelahTvAudio.getAvailableArabicVoices === "function"
                  ? window.TaaleelahTvAudio.getAvailableArabicVoices().length
                  : 0;
              if (voicesCount !== this._lastVoiceCount) {
                this._lastVoiceCount = voicesCount;
                this._render();
              }
            }
          });
        }
      }

      this._render();

      if (!this.roomCode || !this.room) {
        await this._createReadyRoom();
      }
    }

    close() {
      this._stopCountdownLoop();
      if (this._audioStateUnsub) {
        try {
          this._audioStateUnsub();
        } catch (_e) {}
        this._audioStateUnsub = null;
      }
      if (window.TaaleelahTvAudio) {
        if (typeof window.TaaleelahTvAudio.stopNarrator === "function") {
          window.TaaleelahTvAudio.stopNarrator({ clearQueue: true, reason: "mafia_hub_close" });
        }
        if (typeof window.TaaleelahTvAudio.setAmbienceMode === "function") {
          window.TaaleelahTvAudio.setAmbienceMode("off");
        }
      }
      if (window.TaaleelahTvPartyGames) {
        if (typeof window.TaaleelahTvPartyGames._clearNightStepTimer === "function") {
          window.TaaleelahTvPartyGames._clearNightStepTimer();
        }
        if (typeof window.TaaleelahTvPartyGames._stopNightFailsafeWatchdog === "function") {
          window.TaaleelahTvPartyGames._stopNightFailsafeWatchdog();
        }
      }
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.disconnect === "function") {
        window.TaaleelahTvRoomSync.disconnect();
      }

      this.roomCode = "";
      this.joinUrl = "";
      this.tvUrl = "";
      this.connected = false;
      this.loadingRoom = false;
      this.roomError = "";
      this.room = null;
      this._lastRenderedPhase = null;
      this._lastNarratorKey = "";
      this._lastSfxTs = 0;
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";
      this._editingSpeechPlayer = "";

      this.setCleanTvMode(false);
      this.isOpenFlag = false;
      this._isOpen = false;
      if (this.modal) {
        this.modal.classList.remove("open");
        this.modal.setAttribute("aria-hidden", "true");
      }
      document.body.style.overflow = "";
    }

    setCleanTvMode(enabled) {
      this.cleanTvMode = Boolean(enabled);
      if (this.modal) {
        this.modal.classList.toggle("is-clean-tv-mode", this.cleanTvMode);
      }
      const exitBtn = document.getElementById("btn-mafia-exit-clean-tv");
      if (exitBtn) exitBtn.hidden = !this.cleanTvMode;
    }

    openTvDisplayForRoom() {
      const targetUrl =
        this.tvUrl ||
        (this.roomCode
          ? `${window.location.origin}/?mode=tv&room=${encodeURIComponent(this.roomCode)}`
          : `${window.location.origin}/?mode=tv`);
      try {
        window.open(targetUrl, "_blank", "noopener");
      } catch (_e) {
        window.location.href = targetUrl;
      }
    }

    _toast(msg, type = "info") {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, type);
      }
    }

    async _createReadyRoom() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || typeof sync.createHubPartyRoom !== "function") {
        this.roomError = "تعذّر تحميل محرك غرف «تعليلة TV» — يرجى تحديث الصفحة والمحاولة مجدداً.";
        this._render();
        return;
      }
      this.loadingRoom = true;
      this.roomError = "";
      this._lastNarratorKey = "";
      this._lastSfxTs = 0;
      this._render();

      try {
        const res = await sync.createHubPartyRoom({
          defaultGame: "mafia",
          onRoomUpdate: (roomData) => this._handleRoomUpdate(roomData),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            if (this.isOpenFlag) this._updateConnectionPillOnly();
          }
        });
        if (!this.isOpenFlag) {
          sync.disconnect();
          return;
        }
        this.roomCode = res.roomCode;
        this.joinUrl = res.joinUrl;
        this.tvUrl = res.tvUrl;
        this.transport = res.transport || "firebase";
        this.room = res.room;
        this.connected = true;
        this.loadingRoom = false;
        this._qrCacheUrl = "";
        this._render();
        this._toast(`🕶️ غرفة المافيا جاهزة! كود الغرفة: ${res.roomCode}`, "success");
      } catch (err) {
        this.loadingRoom = false;
        this.roomError =
          (window.AlMaidanFriendlyError &&
            window.AlMaidanFriendlyError(err, "تعذّر إنشاء غرفة المافيا حالياً — تحقق من الاتصال وحاول مجدداً.")) ||
          (err && err.message) ||
          "تعذّر إنشاء غرفة المافيا حالياً.";
        this._render();
      }
    }

    _updateConnectionPillOnly() {
      const el = document.getElementById("mh-conn-pill");
      if (!el) return;
      el.className = `mh-conn-pill ${this.connected ? "is-on" : "is-off"}`;
      el.textContent = this.connected ? "🟢 متصل" : "🟡 جاري الاتصال...";
    }

    _handleRoomUpdate(roomData) {
      if (!this.isOpenFlag || !roomData) return;
      this.room = roomData;

      const meta = roomData.meta || {};
      const pub = roomData.partyGame && roomData.partyGame.public;

      if (pub && pub.gameType === "mafia") {
        // مزامنة الأجواء الصوتية التفاعلية حسب المرحلة الحالية
        this._syncMafiaAmbience(pub, meta);

        // مؤثرات المراحل
        if (pub.sfx && pub.sfx.type && Number(pub.sfx.ts) > this._lastSfxTs) {
          const isStale = this._lastSfxTs === 0 && Date.now() - Number(pub.sfx.ts) > 4000;
          this._lastSfxTs = Number(pub.sfx.ts);
          if (!isStale && !meta.tvMuted) {
            this._playPartySfx(pub.sfx.type);
          }
        }

        // تشغيل الراوي الهجين الذكي (الإعلانات الديناميكية بأسماء اللاعبين + ملفات MP3 الثابتة للمراحل)
        const cueKey = resolveMafiaNarratorCueKey(pub);
        const hasPayload = Boolean(pub.narratorPayload && (pub.narratorPayload.fullText || pub.narratorPayload.leadIn));
        const speechKey =
          pub.narratorSpeechKey ||
          (cueKey
            ? `${pub.roundId}:${pub.phase}:${pub.nightNumber || 1}:${pub.nightStep || ""}:${pub.nightStepStage || ""}:${pub.revoteCount || 0}:${cueKey}`
            : hasPayload
              ? `${pub.roundId}:${pub.phase}:${pub.nightNumber || 1}:${pub.narratorPayload.eventType || "ann"}`
              : "");
        if ((hasPayload || cueKey || pub.narratorCaption) && speechKey && speechKey !== this._lastNarratorKey) {
          this._lastNarratorKey = speechKey;
          if (!meta.tvMuted && !meta.narratorMuted && window.TaaleelahTvAudio) {
            if (hasPayload && typeof window.TaaleelahTvAudio.playMafiaAnnouncement === "function") {
              window.TaaleelahTvAudio.playMafiaAnnouncement(pub.narratorPayload, { speechKey });
            } else if (cueKey && typeof window.TaaleelahTvAudio.playNarratorCue === "function") {
              window.TaaleelahTvAudio.playNarratorCue(cueKey, pub.narratorCaption || "", { speechKey });
            } else if (pub.narratorCaption && typeof window.TaaleelahTvAudio.playMafiaAnnouncement === "function") {
              window.TaaleelahTvAudio.playMafiaAnnouncement(pub.narratorCaption, { speechKey });
            } else if (pub.narratorCaption && typeof window.TaaleelahTvAudio.speakNarrator === "function") {
              window.TaaleelahTvAudio.speakNarrator(pub.narratorCaption, { speechKey });
            }
          }
        }

        // حفظ النتيجة في أرشيف قاعة الشرف (hof-mafia) عند إعلان الفائز
        if (pub.phase === "summary" && pub.winnerTeam) {
          this._recordMafiaHallOfFameOnce(pub);
        }
      } else {
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setAmbienceMode === "function") {
          window.TaaleelahTvAudio.setAmbienceMode("off");
        }
        if (this._lastNarratorKey) {
          this._lastNarratorKey = "";
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.stopNarrator === "function") {
            window.TaaleelahTvAudio.stopNarrator({ clearQueue: true, reason: "lobby" });
          }
        }
      }

      this._syncCountdownLoop(pub);
      this._render();
    }

    _syncMafiaAmbience(pub, meta = {}) {
      const audio = window.TaaleelahTvAudio;
      if (!audio || typeof audio.setAmbienceMode !== "function") return;
      if (!this.isOpenFlag || !pub || pub.gameType !== "mafia" || meta.tvMuted) {
        audio.setAmbienceMode("off");
        return;
      }
      const phase = pub.phase || "";
      if (phase === "night") {
        audio.setAmbienceMode("night");
      } else if (phase === "day_defense") {
        audio.setAmbienceMode("tension");
      } else if (phase === "day_voting") {
        const sync = window.TaaleelahTvRoomSync;
        const now = sync && typeof sync.getServerNow === "function" ? sync.getServerNow() : Date.now();
        const endsAt = Number(pub.phaseEndsAtServer) || 0;
        const remSec = endsAt > 0 ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 99;
        audio.setAmbienceMode(remSec > 0 && remSec <= 10 ? "tension" : "day");
      } else if (phase === "day_reveal" || phase === "day_discussion" || phase === "day_result" || phase === "role_reveal") {
        audio.setAmbienceMode("day");
      } else {
        audio.setAmbienceMode("off");
      }
    }

    _playPartySfx(type) {
      if (!this.isOpenFlag) return;
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playSfx === "function") {
        window.TaaleelahTvAudio.playSfx(type);
        return;
      }
      const a = window.SeenJeemAudio;
      if (!a) return;
      if (type === "night" && typeof a.playMafiaNight === "function") a.playMafiaNight();
      else if (type === "morning" && typeof a.playMafiaDawn === "function") a.playMafiaDawn();
      else if ((type === "vote-reveal" || type === "defense") && typeof a.playMafiaVotePulse === "function") {
        a.playMafiaVotePulse();
      } else if (type === "win" && typeof a.playVictory === "function") a.playVictory();
    }

    _stopCountdownLoop() {
      if (this._countdownInterval) {
        clearInterval(this._countdownInterval);
        this._countdownInterval = null;
      }
      this._lastTimerRem = null;
    }

    _syncCountdownLoop(pub) {
      const endsAt = pub && Number(pub.phaseEndsAtServer) > 0 ? Number(pub.phaseEndsAtServer) : 0;
      const isPaused = Boolean(pub && pub.phase === "day_defense" && pub.defenseState && pub.defenseState.timerPaused);
      if (!endsAt || isPaused) {
        this._stopCountdownLoop();
        return;
      }
      if (this._countdownInterval) return;
      this._lastTimerRem = null;
      this._countdownInterval = setInterval(() => {
        if (!this.isOpenFlag) {
          this._stopCountdownLoop();
          return;
        }
        const curPub = this.room && this.room.partyGame && this.room.partyGame.public;
        const curEnds = curPub && Number(curPub.phaseEndsAtServer) > 0 ? Number(curPub.phaseEndsAtServer) : 0;
        if (!curEnds) {
          this._stopCountdownLoop();
          return;
        }
        const sync = window.TaaleelahTvRoomSync;
        const now = sync && typeof sync.getServerNow === "function" ? sync.getServerNow() : Date.now();
        const rem = Math.max(0, Math.ceil((curEnds - now) / 1000));
        if (rem !== this._lastTimerRem) {
          this._lastTimerRem = rem;
          const el = document.getElementById("mh-live-timer");
          if (el) {
            el.textContent = formatClock(rem);
            el.classList.toggle("danger", rem > 0 && rem <= 10);
          }
          if (
            curPub.phase === "day_voting" &&
            rem > 0 &&
            rem <= 10 &&
            window.TaaleelahTvAudio &&
            typeof window.TaaleelahTvAudio.setAmbienceMode === "function"
          ) {
            const meta = (this.room && this.room.meta) || {};
            if (!meta.tvMuted) {
              window.TaaleelahTvAudio.setAmbienceMode("tension");
            }
          }
        }
      }, 250);
    }

    _recordMafiaHallOfFameOnce(pub) {
      if (!pub || !pub.roundId || this._recordedRoundId === pub.roundId) return;
      this._recordedRoundId = pub.roundId;

      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "المافيا" });
      }

      const store = window.SeenJeemArchiveStore;
      if (!store || typeof store.recordMafiaSession !== "function") return;

      const profileId =
        window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfile === "function"
          ? window.SeenJeemHistoryStore.getActiveProfile().id
          : "default";

      const winnerFaction = pub.winnerTeam === "mafia" ? "mafia" : "citizens";
      const finalRoles = Array.isArray(pub.finalRoles)
        ? pub.finalRoles
        : pub.revealBanner && Array.isArray(pub.revealBanner.revealedPlayers)
          ? pub.revealBanner.revealedPlayers
          : [];
      if (finalRoles.length === 0) return;

      store.recordMafiaSession({
        sessionId: pub.roundId,
        profileId,
        playedAt: Date.now(),
        winnerFaction,
        nightsPlayed: Math.max(1, Number(pub.nightNumber || pub.roundNumber) || 1),
        doctorSaves: 0,
        detectiveHits: 0,
        detectiveChecks: 0,
        players: finalRoles.map((p) => {
          const isMafiaSide = p.role === "mafia" || p.role === "silencer" || p.team === "mafia";
          const won = (winnerFaction === "mafia" && isMafiaSide) || (winnerFaction === "citizens" && !isMafiaSide);
          return {
            name: String(p.name || "لاعب"),
            role: String(p.role || "citizen"),
            won,
            alive: Boolean(p.alive)
          };
        })
      });

      if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
        window.SeenJeemCloudSync.scheduleAutoSync();
      }
    }

    _buildResultCardData(pub) {
      const winnerFaction = pub.winnerTeam === "mafia" ? "mafia" : "citizens";
      const finalRoles = Array.isArray(pub.finalRoles)
        ? pub.finalRoles
        : pub.revealBanner && Array.isArray(pub.revealBanner.revealedPlayers)
          ? pub.revealBanner.revealedPlayers
          : [];
      return {
        sessionId: pub.roundId || `maf_${Date.now().toString(36)}`,
        winnerFaction,
        title: (pub.revealBanner && pub.revealBanner.title) || (winnerFaction === "mafia" ? "🕵️ فازت المافيا!" : "🏘️ فاز المواطنون!"),
        subtitle: (pub.revealBanner && pub.revealBanner.subtitle) || "",
        nightsPlayed: Math.max(1, Number(pub.nightNumber || pub.roundNumber) || 1),
        players: finalRoles.map((p) => {
          const isMafiaSide = p.role === "mafia" || p.role === "silencer" || p.team === "mafia";
          const won = (winnerFaction === "mafia" && isMafiaSide) || (winnerFaction === "citizens" && !isMafiaSide);
          return {
            uid: p.id,
            name: p.name,
            alive: Boolean(p.alive),
            role: p.role,
            roleLabel: p.roleLabel,
            roleIcon: p.roleIcon,
            team: isMafiaSide ? "mafia" : "citizens",
            won
          };
        }),
        highlights: { doctorSaves: 0, detectiveHits: 0, detectiveChecks: 0 },
        timestamp: Date.now()
      };
    }

    _getActivePlayers() {
      const map = (this.room && this.room.players) || {};
      return Object.keys(map)
        .map((id) => ({ id, ...map[id] }))
        .filter((p) => p && p.name && p.role !== "audience" && p.online !== false)
        .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));
    }

    _getAllPlayersById() {
      const map = (this.room && this.room.players) || {};
      const out = new Map();
      Object.keys(map).forEach((id) => {
        if (map[id]) out.set(id, { id, ...map[id] });
      });
      return out;
    }

    _getQrSvg() {
      if (!this.joinUrl || !window.SeenJeemQR) return "";
      if (this._qrCacheUrl !== this.joinUrl) {
        this._qrCacheUrl = this.joinUrl;
        try {
          this._qrCacheSvg = window.SeenJeemQR.toSVG(this.joinUrl, {
            size: 184,
            margin: 3,
            ariaLabel: `رمز QR لغرفة المافيا ${this.roomCode}`
          });
        } catch (_e) {
          this._qrCacheSvg = "";
        }
      }
      return this._qrCacheSvg;
    }

    async _startMafiaRound() {
      const party = window.TaaleelahTvPartyGames;
      if (!party || typeof party.startMafia !== "function") {
        this._toast("⚠️ محرك المافيا غير جاهز حالياً.", "warning");
        return;
      }
      const activePlayers = this._getActivePlayers();
      if (activePlayers.length < 4) {
        this._toast("⚠️ تحتاج لعبة «المافيا» إلى 4 لاعبين متصلين على الأقل.", "warning");
        return;
      }
      if (window.AdInterstitialModal && typeof window.AdInterstitialModal.showBeforeGame === "function") {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "المافيا" });
        if (!proceed) return;
      }
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.unlockAudio === "function") {
        window.TaaleelahTvAudio.unlockAudio();
      }
      this.busyAction = true;
      this._render();
      try {
        const res = await party.startMafia({
          mafiaCount: this.mafiaCount,
          silencerEnabled: this.mafiaSilencerEnabled,
          doctorEnabled: this.mafiaDoctorEnabled,
          detectiveEnabled: this.mafiaDetectiveEnabled,
          nightSec: this.mafiaNightSec,
          discussionSec: this.mafiaDiscussionSec,
          defenseSec: this.mafiaDefenseSec
        });
        if (!res || !res.ok) {
          this._toast(`⚠️ ${(res && res.error) || "تعذّر بدء جولة المافيا."}`, "warning");
        } else if (typeof window.trackEvent === "function") {
          window.trackEvent("game_start", { game_name: "المافيا", players_count: activePlayers.length });
        }
      } finally {
        this.busyAction = false;
        this._render();
      }
    }

    async _handleBodyClick(e) {
      const btn = e.target.closest("button");
      if (!btn || btn.disabled) return;
      const act = btn.dataset.mhAct;
      if (!act) return;

      const sync = window.TaaleelahTvRoomSync;
      const party = window.TaaleelahTvPartyGames;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;

      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.unlockAudio === "function") {
        window.TaaleelahTvAudio.unlockAudio();
      }

      switch (act) {
        case "retry-room":
        case "renew-room":
          await this._createReadyRoom();
          break;
        case "copy-join-url":
          if (this.joinUrl && navigator.clipboard) {
            navigator.clipboard.writeText(this.joinUrl).then(() => {
              this._toast("📋 تم نسخ رابط انضمام اللاعبين (?mode=tv-join)", "success");
            });
          }
          break;
        case "open-tv-room":
          this.openTvDisplayForRoom();
          break;
        case "kick-player": {
          const pid = btn.dataset.pid;
          if (pid && sync && typeof sync.kickRoomPlayer === "function") {
            await sync.kickRoomPlayer(pid);
            this._toast("🚫 تم إخراج اللاعب من الغرفة", "info");
          }
          break;
        }
        case "set-mafia-count": {
          const val = Number(btn.dataset.val);
          if (Number.isFinite(val) && val >= 1 && val <= 3) {
            this.mafiaCount = val;
            this._render();
          }
          break;
        }
        case "toggle-silencer": {
          const activeCount = this._getActivePlayers().length;
          const cur = this.mafiaSilencerEnabled === null ? activeCount >= 5 : Boolean(this.mafiaSilencerEnabled);
          this.mafiaSilencerEnabled = !cur;
          this._render();
          break;
        }
        case "toggle-doctor":
          this.mafiaDoctorEnabled = !this.mafiaDoctorEnabled;
          this._render();
          break;
        case "toggle-detective":
          this.mafiaDetectiveEnabled = !this.mafiaDetectiveEnabled;
          this._render();
          break;
        case "toggle-rules-guide":
          this.rulesGuideOpen = !this.rulesGuideOpen;
          this._render();
          break;
        case "start-mafia":
          await this._startMafiaRound();
          break;
        case "mafia-night":
          if (party) await party.startMafiaNight(1);
          break;
        case "mafia-skip-night-step":
          if (party) await party.skipCurrentMafiaNightStep();
          break;
        case "mafia-confirm-morning":
          if (party) await party.confirmMafiaMorning();
          break;
        case "mafia-discussion":
          if (party) await party.startMafiaDiscussion();
          break;
        case "mafia-voting":
          if (party) await party.startMafiaDayVoting({ isRevote: false });
          break;
        case "mafia-resolve-vote":
          if (party) await party.resolveMafiaDayVoting();
          break;
        case "mafia-defense-timer":
          if (party) await party.toggleMafiaDefenseTimer();
          break;
        case "mafia-revote":
          if (party) await party.revoteMafiaDayVoting();
          break;
        case "mafia-confirm-elim": {
          const targetId = btn.dataset.targetId || null;
          if (party) await party.confirmMafiaDefenseElimination(targetId);
          break;
        }
        case "mafia-acquit-night":
          if (party) await party.acquitMafiaDefenseToNight();
          break;
        case "mafia-next-night":
          if (party && pub) await party.startMafiaNight((Number(pub.nightNumber) || 1) + 1);
          break;
        case "mafia-replay":
          await this._startMafiaRound();
          break;
        case "back-to-lobby":
          if (sync && typeof sync.endPartyGameToLobby === "function") {
            await sync.endPartyGameToLobby();
          }
          break;
        case "toggle-narrator-mute":
          if (sync && typeof sync.toggleNarratorMute === "function") {
            await sync.toggleNarratorMute();
          }
          break;
        case "test-narrator-voice":
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playNarratorCue === "function") {
            window.TaaleelahTvAudio.playNarratorCue(
              "test_voice",
              "أهلاً بكم في لعبة المافيا من تعليلة! صوت الراوي جاهز الآن.",
              { speechKey: `test_${Date.now()}` }
            );
          }
          break;
        case "set-narrator-persona": {
          const val = btn.dataset.val;
          if (val && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setNarratorPrefs === "function") {
            window.TaaleelahTvAudio.setNarratorPrefs({ persona: val });
            this._render();
          }
          break;
        }
        case "set-narrator-rate": {
          const val = Number(btn.dataset.val);
          if (Number.isFinite(val) && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setNarratorPrefs === "function") {
            window.TaaleelahTvAudio.setNarratorPrefs({ rate: val });
            this._render();
          }
          break;
        }
        case "toggle-narrator-ambience": {
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.getNarratorPrefs === "function") {
            const cur = window.TaaleelahTvAudio.getNarratorPrefs();
            window.TaaleelahTvAudio.setNarratorPrefs({ ambienceEnabled: !cur.ambienceEnabled });
            this._render();
          }
          break;
        }
        case "test-player-names": {
          const activeList = this._getActivePlayers().map((p) => p.name);
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.testPlayerNames === "function") {
            window.TaaleelahTvAudio.testPlayerNames(activeList);
            this._toast(
              activeList.length > 0
                ? "جاري نطق أسماء اللاعبين المتصلين للتجربة"
                : "جاري تشغيل رسالة ترحيبية اختبارية للراوي",
              "info"
            );
          }
          break;
        }
        case "edit-player-speech": {
          const pName = String(btn.dataset.playerName || "").trim();
          this._editingSpeechPlayer = this._editingSpeechPlayer === pName ? "" : pName;
          this._render();
          if (this._editingSpeechPlayer) {
            const inp = document.getElementById("mh-custom-speech-input");
            if (inp) {
              inp.focus();
              inp.select();
            }
          }
          break;
        }
        case "save-player-speech": {
          const pName = String(btn.dataset.playerName || this._editingSpeechPlayer || "").trim();
          const inp = document.getElementById("mh-custom-speech-input");
          const spokenVal = inp ? String(inp.value || "").trim() : "";
          if (pName && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setCustomPlayerName === "function") {
            window.TaaleelahTvAudio.setCustomPlayerName(pName, spokenVal);
            this._toast(
              spokenVal ? `تم حفظ النطق البديل: ${spokenVal}` : "تمت إعادة النطق الافتراضي للاعب",
              "success"
            );
          }
          this._editingSpeechPlayer = "";
          this._render();
          break;
        }
        case "clear-player-speech": {
          const pName = String(btn.dataset.playerName || this._editingSpeechPlayer || "").trim();
          if (pName && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setCustomPlayerName === "function") {
            window.TaaleelahTvAudio.setCustomPlayerName(pName, "");
            this._toast("تم مسح النطق البديل واستعادة الافتراضي", "info");
          }
          this._editingSpeechPlayer = "";
          this._render();
          break;
        }
        case "cancel-player-speech":
          this._editingSpeechPlayer = "";
          this._render();
          break;
        case "replay-narrator":
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.replayLastNarrator === "function") {
            window.TaaleelahTvAudio.replayLastNarrator(
              pub && pub.narratorPayload ? pub.narratorPayload : null,
              (pub && pub.narratorCaption) || ""
            );
          }
          break;
        case "result-card":
          if (pub && window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openMafiaResultCard === "function") {
            window.SeenJeemHostBridge.openMafiaResultCard(this._buildResultCardData(pub));
          }
          break;
        case "exit-home":
          this.close();
          break;
        default:
          break;
      }
    }

    _handleBodyChange(e) {
      const target = e.target;
      if (!target) return;
      if (target.id === "mh-narrator-voice-select") {
        const uri = String(target.value || "").trim();
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setNarratorPrefs === "function") {
          window.TaaleelahTvAudio.setNarratorPrefs({ voiceURI: uri });
        }
      }
    }

    _handleBodyKeydown(e) {
      const target = e.target;
      if (!target || target.id !== "mh-custom-speech-input") return;
      if (e.key === "Enter") {
        e.preventDefault();
        const saveBtn = this.body && this.body.querySelector('button[data-mh-act="save-player-speech"]');
        if (saveBtn) saveBtn.click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this._editingSpeechPlayer = "";
        this._render();
      }
    }

    _wireArtFallbacks(container) {
      if (!container) return;
      container.querySelectorAll("img.mh-art-img").forEach((img) => {
        if (img.dataset.fallbackWired) return;
        img.dataset.fallbackWired = "1";
        img.addEventListener("error", () => {
          img.classList.add("is-broken");
          const card = img.closest(".mh-art-card");
          if (card) card.classList.add("is-img-fallback");
        });
      });
    }

    _render() {
      if (!this.body || !this.isOpenFlag) return;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      const isPlayingMafia = Boolean(pub && pub.gameType === "mafia");
      const renderPhaseKey = this.loadingRoom
        ? "loading"
        : this.roomError && !this.roomCode
          ? "error"
          : isPlayingMafia
            ? `mafia:${pub.phase || "role_reveal"}`
            : "lobby";

      const prevScrollTop = this.body.scrollTop || 0;
      const samePhase = this._lastRenderedPhase === renderPhaseKey;

      let html = "";
      if (this.loadingRoom && !this.roomCode) {
        html = `
          <div class="mh-stage mh-center-card">
            <div class="mh-big-ico">🕶️</div>
            <h2 class="mh-title">جاري إنشاء غرفة «المافيا» الموحّدة...</h2>
            <p class="mh-sub">نجهّز كود الغرفة ورمز QR وملفات الراوي الصوتي الآلي.</p>
          </div>
        `;
      } else if (this.roomError && !this.roomCode) {
        html = `
          <div class="mh-stage mh-center-card">
            <div class="mh-big-ico">⚠️</div>
            <h2 class="mh-title">تعذّر إنشاء غرفة المافيا</h2>
            <p class="mh-sub">${escapeHtml(this.roomError)}</p>
            <button type="button" class="btn btn-primary btn-lg" data-mh-act="retry-room">🔄 إعادة المحاولة</button>
          </div>
        `;
      } else if (!isPlayingMafia) {
        html = this._renderLobbyHtml();
      } else {
        html = this._renderActiveMafiaHtml(pub);
      }

      this.body.innerHTML = html;
      this._wireArtFallbacks(this.body);

      const targetScrollTop = samePhase ? prevScrollTop : 0;
      this.body.scrollTop = targetScrollTop;
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          if (this.body) this.body.scrollTop = targetScrollTop;
        });
      }
      this._lastRenderedPhase = renderPhaseKey;
    }

    _renderLobbyHtml() {
      const players = this._getActivePlayers();
      const activePlayersCount = players.length;
      const party = window.TaaleelahTvPartyGames;
      const maxMafia = Math.max(1, Math.floor((Math.max(4, activePlayersCount) - 1) / 2));
      const rec = party && typeof party.getRecommendedMafiaCounts === "function"
        ? party.getRecommendedMafiaCounts(activePlayersCount)
        : { mafiaCount: 1 };
      const silencerOn =
        this.mafiaSilencerEnabled === null ? activePlayersCount >= 5 : Boolean(this.mafiaSilencerEnabled);
      const effectiveMafia = Math.max(1, Math.min(maxMafia, this.mafiaCount || rec.mafiaCount));
      let displayRegMafia = effectiveMafia;
      if (silencerOn) {
        displayRegMafia = maxMafia === 1 ? 0 : Math.max(1, Math.min(maxMafia - 1, effectiveMafia));
      }
      const totalMafiaSide = displayRegMafia + (silencerOn ? 1 : 0);
      const citizensEst = Math.max(
        0,
        activePlayersCount -
          totalMafiaSide -
          (this.mafiaDoctorEnabled ? 1 : 0) -
          (this.mafiaDetectiveEnabled ? 1 : 0)
      );
      const canStart = Boolean(this.roomCode && activePlayersCount >= 4 && !this.busyAction);
      const isNarratorMuted = Boolean(this.room && this.room.meta && this.room.meta.narratorMuted);
      const audioEngine = window.TaaleelahTvAudio;
      const narratorPrefs =
        audioEngine && typeof audioEngine.getNarratorPrefs === "function"
          ? audioEngine.getNarratorPrefs()
          : { persona: "dramatic", rate: 1.0, ambienceEnabled: true, voiceURI: "", customNames: {} };
      const customNamesMap = narratorPrefs.customNames || {};
      const arabicVoices =
        audioEngine && typeof audioEngine.getAvailableArabicVoices === "function"
          ? audioEngine.getAvailableArabicVoices()
          : [];
      this._lastVoiceCount = arabicVoices.length;

      const personaChoices = [
        { id: "dramatic", label: "سينمائي", icon: "drama" },
        { id: "witty", label: "شبابي ساخر", icon: "sparkles" },
        { id: "turbo", label: "سريع", icon: "zap" }
      ];
      const rateChoices = [
        { val: 0.85, label: "0.85×" },
        { val: 1.0, label: "1.0×" },
        { val: 1.2, label: "1.2×" }
      ];
      const getSavedCustomSpeech = (rawName) => {
        const key = String(rawName || "").trim();
        if (!key) return "";
        if (customNamesMap[key]) return customNamesMap[key];
        const low = key.toLowerCase();
        const foundKey = Object.keys(customNamesMap).find((k) => String(k).trim().toLowerCase() === low);
        return foundKey ? customNamesMap[foundKey] : "";
      };

      return `
        <div class="mafia-stage mh-lobby-stage">
          <div class="mafia-intro-banner mh-intro-banner">
            <div>
              <strong>🕶️ المافيا — محرك «تعليلة TV» الموحّد والراوي الصوتي الآلي</strong>
              <p>نفس تجربة محاكي التلفزيون 100%: بطاقات أدوار مرسومة، عزل كامل للأسرار على جوالات اللاعبين، ليل متسلسل تلقائي مع صوت الراوي، ودفاع وإعادة تصويت!</p>
            </div>
            <div class="mafia-intro-actions">
              <span id="mh-conn-pill" class="mh-conn-pill ${this.connected ? "is-on" : "is-off"}">${this.connected ? "🟢 متصل" : "🟡 جاري الاتصال..."}</span>
              <button type="button" class="btn btn-gold-outline btn-xs" data-mh-act="toggle-rules-guide">
                📖 ${this.rulesGuideOpen ? "إخفاء شرح الأدوار" : "بطاقات الأدوار الخمسة"}
              </button>
            </div>
          </div>

          ${
            this.rulesGuideOpen
              ? `
                <section class="bank-section mh-roles-showcase-section">
                  <div class="bank-section-header">
                    <h3 class="bank-section-title">🃏 الأدوار الخمسة في المافيا الموحّدة</h3>
                    <button type="button" class="btn btn-ghost btn-xxs" data-mh-act="toggle-rules-guide">✕ إغلاق</button>
                  </div>
                  <div class="mh-roles-cards-grid">
                    ${ROLE_SHOWCASE_ORDER.map((rKey) => {
                      const m = MAFIA_CARDS_MANIFEST[rKey];
                      return `
                        <div class="mh-role-preview-card team-${escapeHtml(m.team)}" style="--card-accent:${m.accentColor};--card-glow:${m.glowColor};">
                          <div class="mh-art-card is-thumb">
                            <img class="mh-art-img" src="${m.file}" width="${m.width}" height="${m.height}" loading="lazy" decoding="async" alt="${escapeHtml(m.titleAr)}" />
                            <div class="mh-art-fallback" aria-hidden="true">${m.icon}</div>
                          </div>
                          <div class="mh-role-preview-copy">
                            <strong>${m.icon} ${escapeHtml(m.titleAr)}</strong>
                            <span class="mh-team-badge">${m.team === "mafia" ? "فريق المافيا" : "فريق المواطنين"}</span>
                            <p>${escapeHtml(m.description)}</p>
                          </div>
                        </div>
                      `;
                    }).join("")}
                  </div>
                </section>
              `
              : ""
          }

          <!-- 1) غرفة الانضمام السريع وكود الـ 4 خانات + QR -->
          <section class="bank-section mafia-room-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">📡 غرفة المافيا (?mode=tv-join)</h3>
              <span class="bank-count-pill">🟢 الغرفة نشطة (${activePlayersCount} لاعب)</span>
            </div>

            <div class="mafia-lobby-grid">
              <div class="mafia-qr-panel">
                <div class="mafia-qr-svg">${this._getQrSvg()}</div>
                <div class="mafia-room-code-big">كود الغرفة: <strong id="mh-room-code">${escapeHtml(this.roomCode)}</strong></div>
                <div class="mafia-qr-btns">
                  <button type="button" class="btn btn-secondary btn-xs" data-mh-act="copy-join-url">📋 نسخ رابط الانضمام</button>
                  <a href="${escapeHtml(this.joinUrl)}" target="_blank" rel="noopener" class="btn btn-ghost btn-xs">📱 فتح شاشة لاعب</a>
                  <button type="button" class="btn btn-gold-outline btn-xs" data-mh-act="open-tv-room">📺 عرض على شاشة TV</button>
                </div>
                <div class="mafia-qr-btns">
                  <button type="button" class="btn btn-secondary btn-xs" data-mh-act="test-narrator-voice">🔊 اختبار صوت الراوي</button>
                  <button type="button" class="btn btn-secondary btn-xs" data-mh-act="toggle-narrator-mute">
                    ${isNarratorMuted ? "🔇 الراوي: مكتوم" : "🎙️ الراوي: مفعّل"}
                  </button>
                  <button type="button" class="btn btn-ghost btn-xs" data-mh-act="renew-room">🔄 كود جديد</button>
                </div>
              </div>

              <div class="mafia-players-panel">
                <div class="mafia-sub-head">
                  <strong>اللاعبون المتصلون (${activePlayersCount})</strong>
                  <span class="mafia-count-hint">${activePlayersCount < 4 ? `متبقي ${4 - activePlayersCount} للبدء (الحد الأدنى 4)` : "✅ العدد جاهز للبدء!"}</span>
                </div>
                ${
                  activePlayersCount === 0
                    ? `<div class="empty-inline-note">امسح رمز QR من جوالات اللاعبين أو ادخل عبر الرابط <code>?mode=tv-join&amp;room=${escapeHtml(this.roomCode)}</code> للانضمام فوراً...</div>`
                    : `<div class="mafia-lobby-list">
                        ${players
                          .map((p, idx) => {
                            const customSpoken = getSavedCustomSpeech(p.name);
                            const isEditingThis = this._editingSpeechPlayer === p.name;
                            const autoPreview =
                              audioEngine && typeof audioEngine.normalizeNameForSpeech === "function"
                                ? audioEngine.normalizeNameForSpeech(p.name, {})
                                : p.name;
                            return `
                          <div class="mafia-lobby-player${isEditingThis ? " is-editing-speech" : ""}">
                            <div class="mh-player-row-main">
                              <span class="mafia-player-name">
                                ${mhIcon("user", "mh-inline-ico")}
                                <span>${escapeHtml(p.name)}</span>
                                <small class="mh-player-idx">#${idx + 1}</small>
                                ${p.title ? ` <span class="mh-player-title-pill">${escapeHtml(String(p.title).trim().slice(0, 26))}</span>` : ""}
                                ${
                                  customSpoken
                                    ? `<span class="mh-custom-speech-badge" title="النطق الصوتي المحفوظ">${mhIcon("mic", "mh-inline-ico")}<span>${escapeHtml(customSpoken)}</span></span>`
                                    : ""
                                }
                              </span>
                              <div class="mafia-player-tools">
                                <button
                                  type="button"
                                  class="mh-speech-edit-btn${customSpoken ? " has-custom" : ""}"
                                  data-mh-act="edit-player-speech"
                                  data-player-name="${escapeHtml(p.name)}"
                                  aria-label="تعديل نطق اسم ${escapeHtml(p.name)}"
                                  title="تعديل نطق الاسم صوتياً"
                                >
                                  ${mhIcon("pencil", "mh-inline-ico")}
                                </button>
                                <button type="button" class="btn btn-danger-outline btn-xxs mh-touch-btn" data-mh-act="kick-player" data-pid="${escapeHtml(p.id)}" title="إخراج اللاعب">${mhIcon("ban", "mh-inline-ico")}<span>إخراج</span></button>
                              </div>
                            </div>
                            ${
                              isEditingThis
                                ? `
                              <div class="mh-speech-editor-row">
                                <label class="mh-speech-editor-label" for="mh-custom-speech-input">
                                  ${mhIcon("mic", "mh-inline-ico")}
                                  <span>النطق البديل (مثلاً: عبود)</span>
                                </label>
                                <div class="mh-speech-editor-controls">
                                  <input
                                    type="text"
                                    id="mh-custom-speech-input"
                                    class="mh-speech-input"
                                    maxlength="40"
                                    value="${escapeHtml(customSpoken)}"
                                    placeholder="${escapeHtml(autoPreview || p.name)}"
                                    autocomplete="off"
                                  />
                                  <button type="button" class="mh-editor-btn is-save" data-mh-act="save-player-speech" data-player-name="${escapeHtml(p.name)}" title="حفظ النطق">
                                    ${mhIcon("check", "mh-inline-ico")}<span>حفظ</span>
                                  </button>
                                  ${
                                    customSpoken
                                      ? `<button type="button" class="mh-editor-btn is-clear" data-mh-act="clear-player-speech" data-player-name="${escapeHtml(p.name)}" title="مسح النطق المخصص">${mhIcon("rotate-ccw", "mh-inline-ico")}</button>`
                                      : ""
                                  }
                                  <button type="button" class="mh-editor-btn is-cancel" data-mh-act="cancel-player-speech" title="إلغاء">
                                    ${mhIcon("x", "mh-inline-ico")}
                                  </button>
                                </div>
                              </div>
                            `
                                : ""
                            }
                          </div>
                        `;
                          })
                          .join("")}
                      </div>`
                }
              </div>
            </div>
          </section>

          <!-- 2) إعدادات التوزيع المطابقة 100% لمحاكي التلفزيون (tvRoomJoinView.js) -->
          <section class="bank-section mafia-config-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">⚙️ توزيع الأدوار وقواعد الجلسة</h3>
              <span class="bank-count-pill">🕵️ ${displayRegMafia > 0 ? `${displayRegMafia} مافيا` : "0 مافيا"}${silencerOn ? " • 🤐 1 مُسكّت" : ""}${this.mafiaDoctorEnabled ? " • 🩺 طبيب" : ""}${this.mafiaDetectiveEnabled ? " • 🔍 محقق" : ""}</span>
            </div>

            <div class="mafia-config-grid">
              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🕵️ عدد المافيا (توزيع تلقائي ذكي):</span>
                <div class="tactical-pills-row">
                  ${[1, 2, 3]
                    .map(
                      (n) => `
                    <button type="button" class="tactical-opt-btn${effectiveMafia === n ? " active" : ""}" data-mh-act="set-mafia-count" data-val="${n}" ${n > maxMafia ? "disabled" : ""}>
                      ${n} مافيا
                    </button>
                  `
                    )
                    .join("")}
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🎭 الأدوار الخاصة (نفس أدوار المحاكي):</span>
                <div class="tactical-pills-row">
                  <button type="button" id="mh-toggle-silencer" class="tactical-opt-btn${silencerOn ? " active" : ""}" data-mh-act="toggle-silencer">
                    ${silencerOn ? "🤐 المُسكّت: مفعّل" : "🤐 المُسكّت: معطّل"}
                  </button>
                  <button type="button" id="mh-toggle-doctor" class="tactical-opt-btn${this.mafiaDoctorEnabled ? " active" : ""}" data-mh-act="toggle-doctor">
                    ${this.mafiaDoctorEnabled ? "🩺 الطبيب: مفعّل" : "🩺 الطبيب: معطّل"}
                  </button>
                  <button type="button" id="mh-toggle-detective" class="tactical-opt-btn${this.mafiaDetectiveEnabled ? " active" : ""}" data-mh-act="toggle-detective">
                    ${this.mafiaDetectiveEnabled ? "🔍 المحقق: مفعّل" : "🔍 المحقق: معطّل"}
                  </button>
                </div>
              </div>
            </div>

            <div class="mh-dist-summary ${activePlayersCount < 4 ? "is-warn" : "is-ok"}">
              ${
                activePlayersCount < 4
                  ? `⚠️ تحتاج «المافيا» إلى 4 لاعبين متصلين على الأقل (الحالي: ${activePlayersCount}) — قاعدة الجولة الأولى: بدون إقصاء ليلي للتعارف.`
                  : `✅ التوزيع: ${displayRegMafia > 0 ? `${displayRegMafia} مافيا • ` : ""}${silencerOn ? "1 🤐 مُسكّت • " : ""}${this.mafiaDoctorEnabled ? "1 🩺 طبيب • " : ""}${this.mafiaDetectiveEnabled ? "1 🔍 محقق • " : ""}${citizensEst} 🏘️ مواطن (الجولة الأولى بدون إقصاء)`
              }
            </div>
          </section>

          <!-- 3) لوحة إعدادات الراوي الذكي (Editorial Dark Studio — أيقونات SVG موحدة) -->
          <section class="bank-section mh-narrator-studio-section" aria-label="إعدادات الراوي الذكي">
            <div class="bank-section-header mh-narrator-studio-head">
              <h3 class="bank-section-title mh-narrator-studio-title">
                ${mhIcon("mic", "mh-section-ico")}
                <span>إعدادات الراوي الذكي</span>
              </h3>
              <span class="mh-narrator-status-pill${narratorPrefs.ambienceEnabled ? " is-active" : ""}">
                ${mhIcon("audio-lines", "mh-inline-ico")}
                <span>${narratorPrefs.persona === "witty" ? "شبابي ساخر" : narratorPrefs.persona === "turbo" ? "سريع" : "سينمائي"}</span>
              </span>
            </div>

            <div class="mh-narrator-grid">
              <div class="mh-narrator-field">
                <span class="mh-narrator-label">${mhIcon("drama", "mh-inline-ico")}<span>شخصية الراوي</span></span>
                <div class="mh-seg-group" role="group" aria-label="شخصية الراوي">
                  ${personaChoices
                    .map(
                      (pc) => `
                    <button
                      type="button"
                      class="mh-seg-btn${narratorPrefs.persona === pc.id ? " is-active" : ""}"
                      data-mh-act="set-narrator-persona"
                      data-val="${pc.id}"
                      aria-pressed="${String(narratorPrefs.persona === pc.id)}"
                    >
                      ${mhIcon(pc.icon, "mh-inline-ico")}
                      <span>${pc.label}</span>
                    </button>
                  `
                    )
                    .join("")}
                </div>
              </div>

              <div class="mh-narrator-field">
                <span class="mh-narrator-label">${mhIcon("timer", "mh-inline-ico")}<span>سرعة الصوت</span></span>
                <div class="mh-seg-group" role="group" aria-label="سرعة صوت الراوي">
                  ${rateChoices
                    .map(
                      (rc) => `
                    <button
                      type="button"
                      class="mh-seg-btn${Number(narratorPrefs.rate) === rc.val ? " is-active" : ""}"
                      data-mh-act="set-narrator-rate"
                      data-val="${rc.val}"
                      aria-pressed="${String(Number(narratorPrefs.rate) === rc.val)}"
                    >
                      <span dir="ltr">${rc.label}</span>
                    </button>
                  `
                    )
                    .join("")}
                </div>
              </div>

              <div class="mh-narrator-field">
                <span class="mh-narrator-label">${mhIcon("music", "mh-inline-ico")}<span>الأجواء الصوتية</span></span>
                <button
                  type="button"
                  id="mh-toggle-ambience"
                  class="mh-ambience-toggle-btn${narratorPrefs.ambienceEnabled ? " is-on" : ""}"
                  data-mh-act="toggle-narrator-ambience"
                  aria-pressed="${String(Boolean(narratorPrefs.ambienceEnabled))}"
                >
                  ${mhIcon(narratorPrefs.ambienceEnabled ? "volume-2" : "volume-x", "mh-inline-ico")}
                  <span>${narratorPrefs.ambienceEnabled ? "مفعّلة" : "مطفأة"}</span>
                </button>
              </div>

              <div class="mh-narrator-field mh-narrator-voice-field">
                <label class="mh-narrator-label" for="mh-narrator-voice-select">${mhIcon("sliders", "mh-inline-ico")}<span>الصوت العربي</span></label>
                <select id="mh-narrator-voice-select" class="mh-narrator-select" aria-label="اختيار الصوت العربي للراوي">
                  <option value="">تلقائي (أفضل صوت عربي متوفر)</option>
                  ${arabicVoices
                    .map(
                      (v) =>
                        `<option value="${escapeHtml(v.voiceURI || v.name)}"${narratorPrefs.voiceURI === (v.voiceURI || v.name) ? " selected" : ""}>${escapeHtml(v.name)} (${escapeHtml(v.lang || "ar")})</option>`
                    )
                    .join("")}
                </select>
                ${
                  arabicVoices.length === 0
                    ? `<p class="mh-narrator-voice-note">${mhIcon("info", "mh-inline-ico")}<span>لم يتم رصد صوت عربي محلي في هذا المتصفح؛ سيعمل النطق بالصوت الافتراضي ومقاطع الاستوديو الجاهزة.</span></p>`
                    : ""
                }
              </div>
            </div>

            <div class="mh-narrator-actions-row">
              <button type="button" id="mh-btn-test-player-names" class="mh-narrator-test-names-btn" data-mh-act="test-player-names">
                ${mhIcon("volume-2", "mh-inline-ico")}
                <span>اختبار نطق الأسماء${activePlayersCount > 0 ? ` (${activePlayersCount})` : ""}</span>
              </button>
            </div>
          </section>

          <div class="mafia-setup-footer">
            <button type="button" class="btn btn-primary btn-lg mafia-start-btn" data-mh-act="start-mafia" ${!canStart ? "disabled" : ""}>
              ${this.busyAction ? "⏳ جاري توزيع الأدوار..." : `🕶️ بدء لعبة المافيا وتوزيع الأدوار السرية (${activePlayersCount} لاعب)`}
            </button>
          </div>
        </div>
      `;
    }

    _renderRoleArtCardHtml(roleKey, { subtitle = "", sizeClass = "" } = {}) {
      const key = resolveRoleKey(roleKey);
      const meta = MAFIA_CARDS_MANIFEST[key] || MAFIA_CARDS_MANIFEST.citizen;
      return `
        <div class="mh-art-card ${sizeClass}" style="--card-accent:${meta.accentColor};--card-glow:${meta.glowColor};">
          <img class="mh-art-img" src="${meta.file}" width="${meta.width}" height="${meta.height}" loading="eager" decoding="async" alt="${escapeHtml(meta.titleAr)}" />
          <div class="mh-art-fallback" aria-hidden="true">${meta.icon}</div>
          <div class="mh-art-caption">
            <strong>${meta.icon} ${escapeHtml(meta.titleAr)}</strong>
            ${subtitle ? `<span>${escapeHtml(subtitle)}</span>` : ""}
          </div>
        </div>
      `;
    }

    _renderActiveMafiaHtml(pub) {
      const phase = pub.phase || "role_reveal";
      const playersById = this._getAllPlayersById();
      const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
      const elimIds = Array.isArray(pub.eliminatedPlayerIds) ? pub.eliminatedPlayerIds : [];
      const readyMap = (pub.readyPlayerIds && typeof pub.readyPlayerIds === "object") ? pub.readyPlayerIds : {};
      const votedMap = (pub.votedPlayerIds && typeof pub.votedPlayerIds === "object") ? pub.votedPlayerIds : {};
      const readyCount = aliveIds.filter((id) => Boolean(readyMap[id])).length;
      const votedCount = aliveIds.filter((id) => Boolean(votedMap[id])).length;
      const totalAlive = Math.max(1, aliveIds.length);
      const rb = pub.revealBanner || null;
      const isNarratorMuted = Boolean(this.room && this.room.meta && this.room.meta.narratorMuted);

      const sync = window.TaaleelahTvRoomSync;
      const now = sync && typeof sync.getServerNow === "function" ? sync.getServerNow() : Date.now();
      const remSec = Number(pub.phaseEndsAtServer) > 0 ? Math.max(0, Math.ceil((Number(pub.phaseEndsAtServer) - now) / 1000)) : 0;

      let stageHtml = "";
      let hostControlsHtml = "";

      if (phase === "role_reveal") {
        const pct = Math.round((readyCount / totalAlive) * 100);
        stageHtml = `
          <div class="mafia-stage mafia-center-stage">
            <div class="mafia-phase-pill">🔐 توزيع الأدوار السرية • ${escapeHtml(pub.categoryName || "المافيا")}</div>
            <h2 class="mafia-big-title">تفقدوا جوالاتكم الآن لكشف أدواركم سراً!</h2>
            <p class="mafia-big-sub">اضغط مطوّلاً على بطاقة دورك في جوالك ثم اضغط «جاهز ✅» — احتفظ بدورك سراً!</p>
            <div class="mh-progress-wrap">
              <div class="mh-progress-head"><span>جاهزية سكان المدينة</span><strong>${readyCount} / ${aliveIds.length}</strong></div>
              <div class="mh-progress-track"><div class="mh-progress-fill" style="width:${pct}%"></div></div>
            </div>
            <div class="mafia-status-chips">
              ${aliveIds
                .map((id) => {
                  const p = playersById.get(id);
                  if (!p) return "";
                  const ok = Boolean(readyMap[id]);
                  return `<div class="mafia-status-chip${ok ? " is-done" : ""}"><span>${ok ? "✅" : "⏳"}</span><span>${escapeHtml(p.name)}</span></div>`;
                })
                .join("")}
            </div>
          </div>
        `;
        hostControlsHtml = `
          <button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-night">
            🌙 بدء طور الليل (جاهز ${readyCount}/${aliveIds.length})
          </button>
        `;
      } else if (phase === "night") {
        const nightNum = Number(pub.nightNumber) || 1;
        const step = pub.nightStep || "night_intro";
        const stage = pub.nightStepStage || "active";
        const character = pub.narratorCharacter || "narrator";
        const stepOrder =
          Array.isArray(pub.nightStepOrder) && pub.nightStepOrder.length > 0
            ? pub.nightStepOrder
            : ["night_intro", "mafia_turn", "detective_turn", "night_awaiting_host"];
        const curIdx = Math.max(0, stepOrder.indexOf(step));
        const stepChipLabel = (sKey) => {
          if (sKey === "night_intro") return "🌙 الليل";
          if (sKey === "mafia_turn") return "🕵️ المافيا";
          if (sKey === "silencer_turn") return "🤐 المُسكّت";
          if (sKey === "doctor_turn") return "🩺 الطبيب";
          if (sKey === "detective_turn") return "🔍 المحقق";
          return "🌅 تأكيد المُقدّم";
        };
        const isSpeaking = Boolean(window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.isSpeaking === "function" && window.TaaleelahTvAudio.isSpeaking());
        const isAwaitingHost = step === "night_awaiting_host";

        stageHtml = `
          <div id="mh-night-character-card" class="mafia-stage mafia-center-stage is-night-theme${isSpeaking ? " is-narrator-speaking" : ""}">
            <div class="mh-night-stepper">
              ${stepOrder
                .map((sKey, idx) => {
                  const cls = idx < curIdx ? "is-done" : idx === curIdx ? "is-current" : "";
                  return `<span class="mh-night-pill ${cls}">${stepChipLabel(sKey)}</span>`;
                })
                .join("")}
            </div>
            <div class="mh-night-stage-grid">
              ${this._renderRoleArtCardHtml(character, { sizeClass: "is-spotlight" })}
              <div class="mh-night-copy">
                <div class="mh-narrator-head">
                  <span class="mafia-phase-pill is-night">🌙 الليلة ${nightNum} • ${escapeHtml(pub.nightStepLabel || "الراوي")}</span>
                  <div id="mh-narrator-wave" class="mh-narrator-wave${isSpeaking ? " is-speaking" : ""}" aria-label="صوت الراوي">
                    <span></span><span></span><span></span><span></span><span></span>
                  </div>
                  <button type="button" class="mh-replay-narrator-btn" data-mh-act="replay-narrator" title="إعادة نطق آخر إعلان للراوي">
                    ${mhIcon("repeat", "mh-inline-ico")}
                    <span>إعادة آخر إعلان</span>
                  </button>
                </div>
                <h2 class="mafia-big-title">${escapeHtml(pub.narratorCaption || "حلّ الليل على المدينة... الجميع يغلق عينيه.")}</h2>
                <p class="mafia-big-sub">
                  ${
                    isAwaitingHost
                      ? "🌅 انتهت جميع أدوار الليل — اضغط زر تأكيد الصباح أدناه لإشراقة اليوم الجديد."
                      : stage === "closing"
                        ? "🌙 يرجع الدور إلى النوم بصمت تام..."
                        : "🔒 الواجهة مفعّلة على جوال صاحب الدور النشط فقط — عزل تام للأسرار."
                  }
                </p>
              </div>
            </div>
          </div>
        `;

        hostControlsHtml = isAwaitingHost
          ? `
            <button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-confirm-morning">
              🌅 تأكيد انتهاء الليل وبدء النقاش النهاري
            </button>
          `
          : `
            <button type="button" class="btn btn-secondary btn-md" data-mh-act="mafia-skip-night-step">
              ⏭️ الانتقال للدور التالي
            </button>
          `;
      } else if (phase === "day_reveal" || phase === "day_discussion") {
        const silencedId = pub.silencedPlayerId || null;
        const silencedName = pub.silencedPlayerName || "";
        const elimPlayer = rb && rb.eliminatedPlayer ? rb.eliminatedPlayer : null;

        stageHtml = `
          <div class="mafia-stage mafia-center-stage ${phase === "day_reveal" ? "is-dawn-theme" : "is-day-theme"}">
            <div class="mafia-phase-pill ${phase === "day_reveal" ? "is-dawn" : "is-day"}">
              ${phase === "day_reveal" ? `🌅 فجر اليوم ${pub.nightNumber || 1}` : `💬 نقاش النهار — اليوم ${pub.nightNumber || 1}`}
            </div>
            <div class="mh-morning-grid${elimPlayer ? " has-card" : ""}">
              ${elimPlayer ? this._renderRoleArtCardHtml(elimPlayer.role, { subtitle: elimPlayer.name, sizeClass: "is-reveal" }) : ""}
              <div class="mh-morning-copy">
                <div class="mafia-dawn-icon">${escapeHtml((rb && rb.icon) || "☀️")}</div>
                <h2 class="mafia-big-title">${escapeHtml((rb && rb.title) || "أشرق الصباح في المدينة!")}</h2>
                <p class="mafia-big-sub">${escapeHtml((rb && rb.subtitle) || "ناقشوا المشتبه بهم قبل بدء التصويت النهاري.")}</p>
                ${
                  phase === "day_discussion" && Number(pub.phaseEndsAtServer) > 0
                    ? `<div id="mh-live-timer" class="mafia-giant-timer${remSec <= 10 ? " danger" : ""}">${formatClock(remSec)}</div>`
                    : ""
                }
              </div>
            </div>
            ${
              silencedName
                ? `<div class="mafia-silenced-banner" role="alert">🤐 تم تسكيت <strong>${escapeHtml(silencedName)}</strong> في هذه الجولة! ممنوع يتكلم طوال النقاش</div>`
                : ""
            }
            ${this._renderAliveDeadChipsHtml(aliveIds, elimIds, playersById, silencedId)}
          </div>
        `;

        hostControlsHtml =
          phase === "day_reveal"
            ? `<button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-discussion">💬 بدء النقاش النهاري</button>`
            : `<button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-voting">🗳️ فتح التصويت النهاري</button>`;
      } else if (phase === "day_voting") {
        const pct = Math.round((votedCount / totalAlive) * 100);
        const silencedId = pub.silencedPlayerId || null;

        stageHtml = `
          <div class="mafia-stage mafia-center-stage is-day-theme">
            <div class="mafia-phase-pill is-vote">
              ${pub.isRevote ? `🔄 تصويت الإعادة (بعد الدفاع) #${Number(pub.revoteCount) || 1}` : `🗳️ التصويت النهاري السري — اليوم ${pub.nightNumber || 1}`}
            </div>
            <h2 class="mafia-big-title">${pub.isRevote ? "تصويت الإعادة — قراركم النهائي!" : "صوّتوا سراً من جوالاتكم!"}</h2>
            ${
              Number(pub.phaseEndsAtServer) > 0
                ? `<div id="mh-live-timer" class="mafia-giant-timer${remSec <= 10 ? " danger" : ""}">${formatClock(remSec)}</div>`
                : ""
            }
            <div class="mh-progress-wrap">
              <div class="mh-progress-head"><span>عداد التصويت الحي</span><strong>${votedCount} / ${aliveIds.length}</strong></div>
              <div class="mh-progress-track"><div class="mh-progress-fill is-amber" style="width:${pct}%"></div></div>
            </div>
            <div class="mafia-status-chips">
              ${aliveIds
                .map((id) => {
                  const p = playersById.get(id);
                  if (!p) return "";
                  const ok = Boolean(votedMap[id]);
                  const isSil = Boolean(silencedId && id === silencedId);
                  return `<div class="mafia-status-chip${ok ? " is-done" : ""}${isSil ? " is-silenced-chip" : ""}"><span>${ok ? "🗳️" : "🤔"}</span><span>${escapeHtml(p.name)}${isSil ? ` <span class="mafia-silenced-badge">مُسكّت 🤐</span>` : ""}</span></div>`;
                })
                .join("")}
            </div>
          </div>
        `;
        hostControlsHtml = `
          <button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-resolve-vote">
            ⚖️ إغلاق التصويت والانتقال للدفاع (${votedCount}/${aliveIds.length})
          </button>
        `;
      } else if (phase === "day_defense") {
        const ds = pub.defenseState || {};
        const accused = Array.isArray(ds.accused) ? ds.accused : [];
        const tally = Array.isArray(ds.voteTally) ? ds.voteTally : [];
        const silencedId = pub.silencedPlayerId || null;
        const isTie = accused.length > 1;
        const isPaused = Boolean(ds.timerPaused);
        const clockTxt = isPaused ? formatClock(Number(ds.remainingSec) || 0) : formatClock(remSec);

        stageHtml = `
          <div class="mafia-stage mafia-center-stage is-dawn-theme">
            <div class="mafia-phase-pill is-vote">⚖️ الدفاع عن النفس ${isTie ? "• تعادل في الأصوات!" : ""}</div>
            <h2 class="mafia-big-title">${isTie ? "تعادل في قفص الاتهام — استمعوا لدفاعهم!" : "قفص الاتهام — وقت الدفاع عن النفس"}</h2>
            <div id="mh-live-timer" class="mafia-giant-timer${!isPaused && remSec <= 10 ? " danger" : ""}">${clockTxt}</div>
            <div class="mh-accused-row">
              ${accused
                .map((a) => {
                  const isSil = Boolean(silencedId && a.id === silencedId);
                  return `
                    <div class="mh-accused-card${isSil ? " is-silenced" : ""}">
                      <span class="mh-votes-badge">🗳️ ${Number(a.votes) || 0} صوت</span>
                      <strong>${escapeHtml(a.name)}</strong>
                      ${isSil ? `<small>🤐 مُسكّت — يدافع بالإشارة فقط!</small>` : ""}
                    </div>
                  `;
                })
                .join("")}
            </div>
            ${this._renderVoteTallyHtml(tally)}
          </div>
        `;
        hostControlsHtml = `
          <button type="button" class="btn btn-secondary btn-md" data-mh-act="mafia-defense-timer">
            ${isPaused ? "▶️ استئناف مؤقت الدفاع" : "⏸️ إيقاف مؤقت الدفاع"}
          </button>
          <button type="button" class="btn btn-gold-outline btn-md" data-mh-act="mafia-revote">
            🔄 إعادة التصويت
          </button>
          ${
            isTie
              ? accused
                  .map(
                    (a) => `
                  <button type="button" class="btn btn-danger btn-md" data-mh-act="mafia-confirm-elim" data-target-id="${escapeHtml(a.id)}">
                    🔨 تأكيد إقصاء ${escapeHtml(a.name)}
                  </button>
                `
                  )
                  .join("")
              : `
                <button type="button" class="btn btn-danger btn-md" data-mh-act="mafia-confirm-elim">
                  🔨 تأكيد الإقصاء (${escapeHtml((accused[0] && accused[0].name) || "المُتّهم")})
                </button>
              `
          }
          <button type="button" class="btn btn-primary btn-md" data-mh-act="mafia-acquit-night">
            🛡️ تبرئة والانتقال لليل
          </button>
        `;
      } else if (phase === "day_result") {
        const tally = (rb && Array.isArray(rb.voteTally)) ? rb.voteTally : [];
        const elimPlayer = rb && rb.eliminatedPlayer ? rb.eliminatedPlayer : null;

        stageHtml = `
          <div class="mafia-stage mafia-center-stage is-day-theme">
            <div class="mafia-phase-pill is-vote">📊 نتيجة التصويت النهاري</div>
            <div class="mh-morning-grid${elimPlayer ? " has-card" : ""}">
              ${elimPlayer ? this._renderRoleArtCardHtml(elimPlayer.role, { subtitle: elimPlayer.name, sizeClass: "is-reveal" }) : ""}
              <div class="mh-morning-copy">
                <h2 class="mafia-big-title">${escapeHtml((rb && rb.title) || "نتيجة التصويت")}</h2>
                <p class="mafia-big-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
              </div>
            </div>
            ${this._renderVoteTallyHtml(tally)}
          </div>
        `;
        hostControlsHtml = `
          <button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-next-night">
            🌙 الانتقال إلى الليلة ${(Number(pub.nightNumber) || 1) + 1}
          </button>
        `;
      } else if (phase === "summary") {
        const winnerIsMafia = pub.winnerTeam === "mafia";
        const revealed = Array.isArray(pub.finalRoles)
          ? pub.finalRoles
          : rb && Array.isArray(rb.revealedPlayers)
            ? rb.revealedPlayers
            : [];

        stageHtml = `
          <div class="mafia-stage mafia-gameover-stage ${winnerIsMafia ? "is-mafia-win" : "is-citizens-win"}">
            <div class="mafia-gameover-hero">
              <div class="mafia-winner-icon">${winnerIsMafia ? "🕵️🏆" : "🏘️🏆"}</div>
              <h2 class="mafia-big-title">${escapeHtml((rb && rb.title) || (winnerIsMafia ? "فازت المافيا!" : "فاز المواطنون!"))}</h2>
              <p class="mafia-big-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
            </div>
            <div class="mh-summary-roles-grid">
              ${revealed
                .map((p) => {
                  const key = resolveRoleKey(p.role, p.roleLabel);
                  const m = MAFIA_CARDS_MANIFEST[key] || MAFIA_CARDS_MANIFEST.citizen;
                  return `
                    <div class="mh-summary-role-card team-${escapeHtml(m.team)}" style="--card-accent:${m.accentColor};--card-glow:${m.glowColor};">
                      <div class="mh-art-card is-mini">
                        <img class="mh-art-img" src="${m.file}" width="${m.width}" height="${m.height}" loading="lazy" decoding="async" alt="${escapeHtml(m.titleAr)}" />
                        <div class="mh-art-fallback" aria-hidden="true">${m.icon}</div>
                      </div>
                      <div class="mh-summary-role-info">
                        <strong>${escapeHtml(p.name)}</strong>
                        <span>${m.icon} ${escapeHtml(p.roleLabel || m.titleAr)}</span>
                        <em class="mafia-life-pill ${p.alive ? "is-alive" : "is-dead"}">${p.alive ? "🟢 نجا" : "💀 أُقصي"}</em>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        `;
        hostControlsHtml = `
          <button type="button" class="btn btn-gold-outline btn-lg" data-mh-act="result-card">📸 حفظ / مشاركة بطاقة النتيجة</button>
          <button type="button" class="btn btn-primary btn-lg" data-mh-act="mafia-replay">🔁 جولة جديدة (نفس الغرفة)</button>
          <button type="button" class="btn btn-secondary btn-md" data-mh-act="back-to-lobby">⚙️ العودة للوبي وتعديل الأدوار</button>
        `;
      }

      return `
        <div class="mh-active-wrap">
          <div class="mh-room-strip">
            <span>📡 غرفة: <strong>${escapeHtml(this.roomCode)}</strong></span>
            <div class="mh-room-strip-actions">
              <button type="button" class="mh-replay-narrator-btn" data-mh-act="replay-narrator" title="إعادة نطق آخر إعلان للراوي">
                ${mhIcon("repeat", "mh-inline-ico")}
                <span>إعادة آخر إعلان</span>
              </button>
              <button type="button" class="btn btn-ghost btn-xxs mh-touch-btn" data-mh-act="toggle-narrator-mute">
                ${mhIcon(isNarratorMuted ? "mic-off" : "mic", "mh-inline-ico")}
                <span>${isNarratorMuted ? "الراوي مكتوم" : "الراوي مفعّل"}</span>
              </button>
              <button type="button" class="btn btn-gold-outline btn-xxs mh-touch-btn" data-mh-act="open-tv-room">${mhIcon("tv", "mh-inline-ico")}<span>فتح على TV</span></button>
              <button type="button" class="btn btn-ghost btn-xxs mh-touch-btn" data-mh-act="back-to-lobby">${mhIcon("home", "mh-inline-ico")}<span>اللوبي</span></button>
            </div>
          </div>
          ${stageHtml}
          <div class="mafia-host-actions mh-host-actions-bar">
            ${hostControlsHtml}
          </div>
        </div>
      `;
    }

    _renderAliveDeadChipsHtml(aliveIds, elimIds, playersById, silencedId) {
      return `
        <div class="mafia-roster-split">
          <div class="mafia-roster-col">
            <h4>🟢 الأحياء (${aliveIds.length})</h4>
            <div class="mafia-status-chips">
              ${aliveIds
                .map((id) => {
                  const p = playersById.get(id);
                  if (!p) return "";
                  const isSil = Boolean(silencedId && id === silencedId);
                  return `<span class="mafia-status-chip is-alive-chip${isSil ? " is-silenced-chip" : ""}">${isSil ? "🤐" : "👤"} ${escapeHtml(p.name)}${isSil ? ` <span class="mafia-silenced-badge">مُسكّت</span>` : ""}</span>`;
                })
                .join("")}
            </div>
          </div>
          ${
            elimIds.length > 0
              ? `
                <div class="mafia-roster-col is-dead-col">
                  <h4>💀 المُقصَون (${elimIds.length})</h4>
                  <div class="mafia-status-chips">
                    ${elimIds
                      .map((id) => {
                        const p = playersById.get(id);
                        if (!p) return "";
                        return `<span class="mafia-status-chip is-dead-chip">👻 ${escapeHtml(p.name)}</span>`;
                      })
                      .join("")}
                  </div>
                </div>
              `
              : ""
          }
        </div>
      `;
    }

    _renderVoteTallyHtml(tally) {
      if (!Array.isArray(tally) || tally.length === 0) return "";
      return `
        <div class="mafia-votes-table">
          ${tally
            .map(
              (item) => `
            <div class="mafia-tally-pill${item.targetId === "skip" ? " is-skip" : ""}">
              <span>${escapeHtml(item.targetName)}</span>
              <strong>${Number(item.votes) || 0} صوت</strong>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    }
  }

  window.SeenJeemMafia = new UnifiedMafiaHubController();
})();
