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

  function tvjIcon(name, cls = "") {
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

  function tvjTeamDot(team) {
    return `<span class="tvj-team-dot is-team-${team === "B" ? "b" : "a"}" aria-hidden="true"></span>`;
  }

  function tvjConnMarkup(isConnected) {
    return `<span class="tvj-conn-dot" aria-hidden="true"></span><span>${isConnected ? "متصل" : "يعيد الاتصال..."}</span>`;
  }

  const TVJ_GAME_ICON_MAP = Object.freeze({
    trivia: "target",
    audience_challenge: "mic",
    speed: "zap",
    charades: "drama",
    out_of_loop: "detective",
    mafia: "mask"
  });

  function tvjGameIcon(gameId, cls = "") {
    const key = TVJ_GAME_ICON_MAP[String(gameId || "")] || "gamepad-2";
    return tvjIcon(key, cls);
  }

  const HOST_SFX_COOLDOWN_MS = 1200;
  const HOST_SOUNDBOARD_ITEMS = Object.freeze([
    { type: "applause", label: "تصفيق", icon: "sparkles" },
    { type: "drumroll", label: "تشويق", icon: "audio-lines" },
    { type: "sad_trombone", label: "أوبس!", icon: "music" },
    { type: "fanfare", label: "انتصار", icon: "trophy" }
  ]);

  const PARTY_CARDS_MANIFEST = Object.freeze({
    mafia: {
      file: "/assets/images/party-cards/mafia.webp",
      width: 640,
      height: 960,
      titleAr: "المافيا",
      accentColor: "#ef4444",
      glowColor: "rgba(239, 68, 68, 0.55)"
    },
    silencer: {
      file: "/assets/images/party-cards/silencer.webp",
      width: 640,
      height: 960,
      titleAr: "المُسكّت",
      accentColor: "#a855f7",
      glowColor: "rgba(168, 85, 247, 0.55)"
    },
    doctor: {
      file: "/assets/images/party-cards/doctor.webp",
      width: 640,
      height: 960,
      titleAr: "الطبيب",
      accentColor: "#10b981",
      glowColor: "rgba(16, 185, 129, 0.55)"
    },
    detective: {
      file: "/assets/images/party-cards/detective.webp",
      width: 640,
      height: 960,
      titleAr: "المحقق",
      accentColor: "#38bdf8",
      glowColor: "rgba(56, 189, 248, 0.55)"
    },
    citizen: {
      file: "/assets/images/party-cards/citizen.webp",
      width: 640,
      height: 960,
      titleAr: "المواطن",
      accentColor: "#f59e0b",
      glowColor: "rgba(245, 158, 11, 0.50)"
    },
    narrator: {
      file: "/assets/images/party-cards/narrator.webp",
      width: 640,
      height: 960,
      titleAr: "الراوي",
      accentColor: "#d4af37",
      glowColor: "rgba(212, 175, 55, 0.60)"
    },
    out_of_loop_impostor: {
      file: "/assets/images/party-cards/out_of_loop_impostor.webp",
      width: 640,
      height: 960,
      titleAr: "أنت برا السالفة!",
      accentColor: "#f43f5e",
      glowColor: "rgba(244, 63, 94, 0.60)"
    },
    out_of_loop_insider: {
      file: "/assets/images/party-cards/out_of_loop_insider.webp",
      width: 640,
      height: 960,
      titleAr: "أنت داخل السالفة!",
      accentColor: "#eab308",
      glowColor: "rgba(234, 179, 8, 0.55)"
    }
  });

  let _partyCardsPreloaded = false;
  function preloadPartyCardsOnce() {
    if (_partyCardsPreloaded || typeof Image === "undefined") return;
    _partyCardsPreloaded = true;
    Object.keys(PARTY_CARDS_MANIFEST).forEach((key) => {
      const meta = PARTY_CARDS_MANIFEST[key];
      if (!meta || !meta.file) return;
      try {
        const img = new Image();
        img.decoding = "async";
        img.src = meta.file;
      } catch (_err) {}
    });
  }

  function getTvJoinCrescentSvg() {
    return `
      <svg class="tvj-shield-crescent-svg" viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
        <defs>
          <linearGradient id="tvjGoldCrescent" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fef08a" />
            <stop offset="50%" stop-color="#fbbf24" />
            <stop offset="100%" stop-color="#b45309" />
          </linearGradient>
        </defs>
        <path fill="url(#tvjGoldCrescent)" d="M40.5 8.5C27.2 8.5 16.5 19.2 16.5 32.5S27.2 56.5 40.5 56.5c4.8 0 9.3-1.4 13-3.9-2.8.8-5.8 1-8.8.4-11.2-2.2-18.5-13-16.3-24.2 1.6-8.1 7.8-14.4 15.8-16.2-1.2-.1-2.4-.1-3.7-.1z"/>
        <circle cx="46.5" cy="21" r="3.2" fill="#fef08a"/>
        <circle cx="52.5" cy="30" r="2" fill="#fde68a" opacity="0.85"/>
      </svg>
    `;
  }

  function resolveMafiaCardMeta(roleKey) {
    const k = String(roleKey || "citizen").toLowerCase();
    return PARTY_CARDS_MANIFEST[k] || PARTY_CARDS_MANIFEST.citizen;
  }

  const TVJ_FALLBACK_TITLES = Object.freeze([
    { id: "smart", label: "اللاعب الذكي", icon: "brain", isEarned: false },
    { id: "detective", label: "المحقق", icon: "detective", isEarned: false },
    { id: "night-king", label: "ملك السهرة", icon: "crown", isEarned: false },
    { id: "sniper", label: "قناص النقاط", icon: "crosshair", isEarned: false },
    { id: "camo", label: "سيد التمويه", icon: "mask", isEarned: false },
    { id: "quiz-champ", label: "بطل المسابقات", icon: "trophy", isEarned: false },
    { id: "round-star", label: "نجم الجولة", icon: "star", isEarned: false },
    { id: "challenger", label: "عاشق التحدي", icon: "flame", isEarned: false }
  ]);

  function tvjSanitizeTitle(raw) {
    if (window.SeenJeemProfileUtils && typeof window.SeenJeemProfileUtils.sanitizePlayerTitle === "function") {
      return window.SeenJeemProfileUtils.sanitizePlayerTitle(raw);
    }
    if (typeof raw !== "string") return "";
    return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().replace(/\s+/g, " ").slice(0, 26);
  }

  function tvjGetTitleMeta(titleLabel) {
    const clean = tvjSanitizeTitle(titleLabel);
    if (!clean) return { label: "", icon: "award", isEarned: false };
    if (window.SeenJeemProfileUtils && typeof window.SeenJeemProfileUtils.getTitleMeta === "function") {
      return window.SeenJeemProfileUtils.getTitleMeta(clean);
    }
    const found = TVJ_FALLBACK_TITLES.find((t) => t.label === clean);
    return found || { label: clean, icon: "award", isEarned: false };
  }

  function tvjGetAvailableTitles() {
    if (window.SeenJeemProfile && typeof window.SeenJeemProfile.getAvailableTitles === "function") {
      try {
        const res = window.SeenJeemProfile.getAvailableTitles();
        if (res && Array.isArray(res.unlocked) && res.unlocked.length > 0) {
          return res.unlocked;
        }
      } catch (_e) {}
    }
    return TVJ_FALLBACK_TITLES.slice();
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
      this.formTitle = "";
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
      this.playerTitle = "";
      this.playerTeam = "A";
      this.playerRole = "player"; // "player" | "audience"
      this.liveTitlePickerOpen = false;
      this.titleUpdateBusy = false;
      this.connected = false;
      this.room = null;
      this.transport = "firebase";

      // حالة التفاعلات الحية وبطاقة الستوري
      this.reactionCooldownUntil = 0;
      this._reactionCooldownTimer = null;
      this.reactionToast = "";
      this.soundboardOpen = true;
      this.hostSfxCooldownUntil = 0;
      this._hostSfxCooldownTimer = null;
      this.hostSfxActiveType = "";
      this.hostSfxToast = "";
      this._recapDataUrl = "";
      this._recapSig = "";
      this.recapBusy = false;

      // اختيارات ريموت المُقدّم قبل بدء الجولة
      this.selectedGameId = "trivia";
      this.selectedCategoryId = "all";
      this.selectedSubcategoryIds = [];
      this.subcatSearchQuery = "";
      this.selectedDurationSec = 30;
      this.teamANameInput = "الفريق الأول";
      this.teamBNameInput = "الفريق الثاني";
      this.hostSubTab = "remote"; // "remote" | "players"

      // إعدادات ألعاب الحفلات (المرحلة الثالثة + من غير كلام Zero-Leak)
      this.oolCategoryId = "random";
      this.oolSelectedSubcategoryIds = [];
      this.oolOutCount = 1;
      this.oolDiscussionSec = 120;
      this.charadesSubcategoryIds = [];
      this.charadesDurationSec = 90;
      this.charadesActorId = "";
      this.mafiaCount = 1;
      this.mafiaSilencerEnabled = null; // null = تفعيل تلقائي عند 5 لاعبين فأكثر
      this.mafiaDoctorEnabled = true;
      this.mafiaDetectiveEnabled = true;
      this.mafiaNightSec = 35;
      this.mafiaDiscussionSec = 90;
      this.mafiaDefenseSec = 45;
      this.feudPackId = "all";
      this.feudTotalRounds = 4;
      this.feudEnableFastMoney = true;
      this._feudMatcherQuery = "";
      this._feudMatcherFeedback = null;
      this._feudLastMatchedIdx = -1;
      this._feudLastRoundKey = "";
      this._feudHostStructKey = "";
      this.myPartySecret = null;
      this.secretPeeking = false;
      this._submittedActionKey = "";
      this._submittedNightSteps = new Set();
      this._checkedNightStepActions = new Set();
      this._partyBusy = false;
      this._boundReleasePeek = null;
      this._pendingRenderAfterPeek = false;
      this._peekReleaseTimer = null;

      // حالة جرس اللاعب وردود الفعل
      this.buzzBusy = false;
      this._lastWinBuzzTs = 0;
      this._winFlashActive = false;
      this._winFlashTimer = null;
      this._wasHost = false;

      this._timerRaf = null;
      this._lastRenderKey = "";
      this._lastRenderedPhase = null;
      this._adminAuthUnsub = null;
      this._bankUnsub = null;
      this._boardBusy = false;

      // حالة السؤال الحاسم السري (TV Final Wager — Stage I6)
      this._fwSetupOpen = false;
      this._fwSelectedCatId = "random";
      this._fwWagerInput = "";
      this._fwAnswerInput = "";
      this._fwBusy = false;
      this._fwMyWager = null;
      this._fwMyAnswer = null;
      this._fwHostWagers = {};
      this._fwHostAnswers = {};
      this._fwHostSubRoundId = "";
      this._fwHostUnsubs = [];
      this._fwCheckedMyRoundId = "";
      this._fwLastRoundId = "";
      this._fwPlayerStructKey = "";
    }

    _isCurrentUserAdmin() {
      try {
        if (
          window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return true;
        }
        if (
          window.parent &&
          window.parent !== window &&
          window.parent.SeenJeemAdminConfig &&
          typeof window.parent.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.parent.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return true;
        }
      } catch (_e) {}
      return false;
    }

    async _toggleAdminSimulator(btnEl = null) {
      if (!this._isCurrentUserAdmin()) return false;
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.dataset.prevHtml = btnEl.innerHTML || "";
        btnEl.textContent = "جاري التحميل...";
      }
      try {
        if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
          await window.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
        }
        if (window.TaaleelahTvSimulator && this._isCurrentUserAdmin()) {
          const opened = await window.TaaleelahTvSimulator.toggle();
          return opened;
        }
        this.errorMsg = "تعذّر تهيئة محاكي الأدمن — يرجى تحديث الصفحة والمحاولة مجدداً.";
        this._render(true);
      } catch (err) {
        try {
          console.warn("[TaaleelahTvJoinView] failed to load admin simulator:", err);
        } catch (_e) {}
        this.errorMsg = "تعذّر تحميل محاكي الأدمن، يرجى التحقق من الاتصال.";
        this._render(true);
      } finally {
        if (btnEl && btnEl.isConnected) {
          btnEl.disabled = false;
          if (btnEl.dataset.prevHtml) btnEl.innerHTML = btnEl.dataset.prevHtml;
        }
      }
      return false;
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

      // تحميل بنك فئات «التحدي الثقافي» الكامل (346+ فئة) فور فتح الريموت وإعادة الرسم لحظياً عند الجاهزية
      if (typeof sync.onBankLoaded === "function" && !this._bankUnsub) {
        this._bankUnsub = sync.onBankLoaded(() => {
          if (this.isOpenFlag) this._render(true);
        });
      }
      if (typeof sync.ensureFullCategoryBankLoaded === "function") {
        sync.ensureFullCategoryBankLoaded().then(() => {
          if (this.isOpenFlag) this._render(true);
        }).catch(() => {});
      }
      this._initJoinBankAutoSync();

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

      if (window.SeenJeemCloudSync) {
        this._lastKnownAdminFlag = this._isCurrentUserAdmin();
        if (typeof window.SeenJeemCloudSync.onChange === "function" && !this._adminAuthUnsub) {
          this._adminAuthUnsub = window.SeenJeemCloudSync.onChange(() => {
            const nowAdmin = this._isCurrentUserAdmin();
            if (nowAdmin !== this._lastKnownAdminFlag) {
              this._lastKnownAdminFlag = nowAdmin;
              if (this.isOpenFlag) this._render(true);
            }
          });
        }
        if (typeof window.SeenJeemCloudSync.init === "function") {
          try {
            window.SeenJeemCloudSync.init();
          } catch (_e) {}
        }
      }

      // استخراج كود ?join= وخيارات التضمين في محاكي الأدمن (simEmbed / simAutoHost)
      let urlCode = "";
      let isSimEmbed = false;
      let isSimAutoHost = false;
      try {
        const sp = new URLSearchParams(window.location.search || window.__TAALEELAH_INITIAL_SEARCH__ || "");
        urlCode = sync.normalizeRoomCode(opts.prefillCode || sp.get("join") || sp.get("room") || "");
        isSimEmbed = sp.get("simEmbed") === "1";
        isSimAutoHost = sp.get("simAutoHost") === "1";
      } catch (_e) {}

      this._simEmbedMode = Boolean(isSimEmbed && this._isCurrentUserAdmin());
      if (this._simEmbedMode) {
        document.body.classList.add("is-tv-sim-embed");
      }

      const saved = this._simEmbedMode ? null : sync.loadPlayerSession();
      this.formCode = urlCode || (saved && saved.roomCode) || "";
      this.formName = (saved && saved.name) || this._getDefaultPlayerName() || (this._simEmbedMode ? "المُقدّم" : "");
      this.formTitle =
        saved && typeof saved.title === "string"
          ? tvjSanitizeTitle(saved.title)
          : this._simEmbedMode
            ? "ملك السهرة"
            : this._getDefaultPlayerTitle();
      this.formRole = (saved && saved.role === "audience") ? "audience" : "player";
      this.formTeam = this.formRole === "audience" ? "audience" : (saved && saved.team === "B" ? "B" : "A");
      this.liveTitlePickerOpen = false;

      this._render(true);

      // الانضمام الفوري كمُقدّم عند الفتح من داخل محاكي لوحة الإدارة (خاص بالأدمن فقط)
      if (this._simEmbedMode && isSimAutoHost && urlCode && !this.joined) {
        this._executeJoin({
          roomCode: urlCode,
          name: this.formName || "المُقدّم",
          title: this.formTitle,
          team: "A",
          role: "player"
        });
        return;
      }

      // Auto-Reconnect تلقائي عند وجود جلسة محفوظة مطابقة (أو عند تحديث الصفحة داخل الغرفة)
      const shouldAutoReconnect =
        !this._simEmbedMode &&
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
      if (this._hostSfxCooldownTimer) {
        clearTimeout(this._hostSfxCooldownTimer);
        this._hostSfxCooldownTimer = null;
      }
      this.hostSfxCooldownUntil = 0;
      this.hostSfxActiveType = "";
      this.hostSfxToast = "";
      this._unbindPeekReleaseListeners();
      this.secretPeeking = false;
      this._clearFinalWagerHostSubs();
      if (this._bankUnsub) {
        try {
          this._bankUnsub();
        } catch (_e) {}
        this._bankUnsub = null;
      }
      this._cleanupJoinBankAutoSync();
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

    isMatchInProgress() {
      return Boolean(this.room && this.room.meta && this.room.meta.status === "playing");
    }

    _initJoinBankAutoSync() {
      const platform = window.AlMaidanPlatform;
      if (platform) {
        if (typeof platform.startRealtimeSync === "function") {
          platform.startRealtimeSync();
        }
        if (typeof platform.on === "function" && !this._joinPlatformBankUnsub) {
          this._joinPlatformBankUnsub = platform.on("bankVersion", (info) => {
            if (!info || !info.updated || !this.isOpenFlag) return;
            const src = String(info.source || "");
            if (src === "tv-manual" || src === "tv-auto-sync" || src.startsWith("tv-join-")) return;
            if (this.isMatchInProgress()) {
              this.pendingBankSync = true;
              return;
            }
            if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.reloadFullCategoryBank === "function") {
              window.TaaleelahTvRoomSync
                .reloadFullCategoryBank({ forceOverrides: false, bustCache: true, source: "tv-join-realtime" })
                .then(() => {
                  if (this.isOpenFlag) {
                    this.statusBanner = "تم تحديث بنك الأسئلة تلقائياً";
                    this._render(true);
                  }
                })
                .catch(() => {});
            }
          });
        }
      }
      if (!this._joinVisibilityHandler) {
        this._joinVisibilityHandler = () => {
          if (document.visibilityState !== "visible" || !this.isOpenFlag) return;
          const now = Date.now();
          if (now - (this._joinLastManifestCheckTs || 0) < 5000) return;
          this._joinLastManifestCheckTs = now;
          const sync = window.TaaleelahTvRoomSync;
          if (!sync || typeof sync.checkForManifestUpdate !== "function") return;
          sync
            .checkForManifestUpdate()
            .then((res) => {
              if (!res || !res.ok || !res.changed) return;
              if (this.isMatchInProgress()) {
                this.pendingBankSync = true;
                return;
              }
              return sync
                .reloadFullCategoryBank({ forceOverrides: true, bustCache: true, source: "tv-join-focus" })
                .then(() => {
                  if (this.isOpenFlag) {
                    this.statusBanner = "تم تحديث بنك الأسئلة تلقائياً";
                    this._render(true);
                  }
                });
            })
            .catch(() => {});
        };
        document.addEventListener("visibilitychange", this._joinVisibilityHandler);
      }
    }

    _cleanupJoinBankAutoSync() {
      if (this._joinPlatformBankUnsub) {
        try {
          this._joinPlatformBankUnsub();
        } catch (_e) {}
        this._joinPlatformBankUnsub = null;
      }
      if (this._joinVisibilityHandler) {
        document.removeEventListener("visibilitychange", this._joinVisibilityHandler);
        this._joinVisibilityHandler = null;
      }
      this.pendingBankSync = false;
    }

    _getDefaultPlayerName() {
      try {
        if (window.SeenJeemProfile && typeof window.SeenJeemProfile.getRoomIdentity === "function") {
          const ident = window.SeenJeemProfile.getRoomIdentity();
          if (ident && ident.name) return String(ident.name).trim().slice(0, 24);
        }
      } catch (_e) {}
      try {
        const cs = window.SeenJeemCloudSync && window.SeenJeemCloudSync.getState ? window.SeenJeemCloudSync.getState() : null;
        if (cs && cs.user && cs.user.displayName) {
          return String(cs.user.displayName).trim().split(" ")[0].slice(0, 20);
        }
      } catch (_e) {}
      return "";
    }

    _getDefaultPlayerTitle() {
      try {
        if (window.SeenJeemProfile && typeof window.SeenJeemProfile.getRoomIdentity === "function") {
          const ident = window.SeenJeemProfile.getRoomIdentity();
          if (ident && typeof ident.title === "string") {
            return tvjSanitizeTitle(ident.title);
          }
        }
      } catch (_e) {}
      return "اللاعب الذكي";
    }

    async _attemptAutoReconnect(saved) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;
      this.autoReconnecting = true;
      this.busy = true;
      this.errorMsg = "";
      this.statusBanner = `جاري إعادة الاتصال بالغرفة ${saved.roomCode}...`;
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
          title: typeof saved.title === "string" ? saved.title : this._getDefaultPlayerTitle(),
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

    async _executeJoin({ roomCode, name, team, role = "player", title = undefined, existingPlayerId = null, isReconnect = false }) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;

      const cleanTitle = typeof title === "string" ? tvjSanitizeTitle(title) : tvjSanitizeTitle(this.formTitle);
      this.busy = true;
      this.errorMsg = "";
      this._render(true);

      try {
        const res = await sync.joinRoom({
          roomCode,
          name,
          team,
          role,
          title: cleanTitle,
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
        this.playerTitle = tvjSanitizeTitle(typeof res.title === "string" ? res.title : cleanTitle);
        this.formTitle = this.playerTitle;
        this.playerTeam = res.team;
        this.playerRole = res.role === "audience" ? "audience" : "player";
        this.transport = res.transport || "firebase";
        this._wasHost = Boolean(res.isHost);

        // حفظ اللقب المختار في ملف اللاعب المحلي/السحابي للاستخدام التلقائي في الجلسات القادمة
        if (!this._simEmbedMode && !isReconnect && window.SeenJeemProfile && typeof window.SeenJeemProfile.setSelectedTitle === "function") {
          try {
            window.SeenJeemProfile.setSelectedTitle(this.playerTitle);
          } catch (_e) {}
        }
        this.statusBanner = isReconnect
          ? `تمت إعادة الاتصال بالغرفة ${res.roomCode} بنجاح`
          : this.playerRole === "audience"
            ? `انضممت للغرفة ${res.roomCode} كجمهور — استمتع بالتفاعل المباشر`
            : res.isHost
              ? "تم تعيينك كمُقدّم الغرفة تلقائياً"
              : `انضممت إلى الغرفة ${res.roomCode}`;

        // تحديث الرابط إلى ?join=XXXX ليحافظ على Auto-Reconnect عند عمل Refresh (إلا في وضع التضمين)
        try {
          if (!this._simEmbedMode && this.standaloneMode && window.history && typeof window.history.replaceState === "function") {
            const url = new URL(window.location.href);
            url.searchParams.set("join", res.roomCode);
            url.searchParams.delete("mode");
            window.history.replaceState({}, "", url.toString());
          }
          if (this._simEmbedMode && window.parent && window.parent !== window) {
            window.parent.postMessage(
              {
                type: "TAALEELAH_REMOTE_SIM_READY",
                roomCode: res.roomCode,
                playerId: res.playerId,
                isHost: Boolean(res.isHost)
              },
              window.location.origin
            );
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
      const prevPartyPhase =
        this.room && this.room.partyGame && this.room.partyGame.public
          ? `${this.room.partyGame.public.roundId}:${this.room.partyGame.public.stage || this.room.partyGame.public.phase}:${this.room.partyGame.public.revealStep || 0}`
          : "";
      this.room = data;
      // مزامنة ثيم الغرفة على جوالات اللاعبين والمُقدّم أيضاً
      try {
        const roomThemeRaw = (data.meta && data.meta.theme) || data.theme || "";
        const valid = { original: true, retro: true, majlis: true };
        const cleanRoomTheme =
          typeof roomThemeRaw === "string" && valid[roomThemeRaw.trim().toLowerCase()]
            ? roomThemeRaw.trim().toLowerCase()
            : window.TaaleelahTheme && typeof window.TaaleelahTheme.load === "function"
              ? window.TaaleelahTheme.load()
              : "original";
        if (window.TaaleelahTheme && typeof window.TaaleelahTheme.apply === "function") {
          window.TaaleelahTheme.apply(cleanRoomTheme, { persist: false });
        } else {
          document.documentElement.dataset.theme = cleanRoomTheme;
        }
      } catch (_themeErr) {}
      if (this.pendingBankSync && !this.isMatchInProgress() && window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.reloadFullCategoryBank === "function") {
        this.pendingBankSync = false;
        window.TaaleelahTvRoomSync
          .reloadFullCategoryBank({ forceOverrides: true, bustCache: true, source: "tv-join-post-match" })
          .then(() => {
            if (this.isOpenFlag) {
              this.statusBanner = "تم تحديث بنك الأسئلة تلقائياً";
              this._render(true);
            }
          })
          .catch(() => {});
      }
      const nextPartyPhase =
        data && data.partyGame && data.partyGame.public
          ? `${data.partyGame.public.roundId}:${data.partyGame.public.stage || data.partyGame.public.phase}:${data.partyGame.public.revealStep || 0}`
          : "";
      if (prevPartyPhase !== nextPartyPhase) {
        this._partyBusy = false;
        if (this.secretPeeking) {
          this.secretPeeking = false;
          this._unbindPeekReleaseListeners();
        }
      }
      if (info && info.transport) this.transport = info.transport;
      if (info && "secret" in info && this.playerRole !== "audience") {
        this.myPartySecret = info.secret || null;
      } else if (this.playerRole !== "audience" && window.TaaleelahTvRoomSync) {
        this.myPartySecret = window.TaaleelahTvRoomSync.getMyPartySecret();
      } else {
        this.myPartySecret = null;
      }

      // Auto-Reconnect: التحقق من إجراء اللاعب الخاص للخطوة الليلية النشطة فقط دون قراءة أي بيانات للآخرين
      const pgPub = data && data.partyGame && data.partyGame.public;
      if (pgPub && (pgPub.gameType === "mafia" || pgPub.gameType === "out_of_loop")) {
        preloadPartyCardsOnce();
      }
      if (
        this.playerRole !== "audience" &&
        pgPub &&
        pgPub.gameType === "mafia" &&
        pgPub.phase === "night" &&
        pgPub.nightStepActionPhase &&
        window.TaaleelahTvRoomSync &&
        typeof window.TaaleelahTvRoomSync.readMyPartyAction === "function"
      ) {
        const stepCheckKey = `${pgPub.roundId}:${pgPub.nightStepActionPhase}`;
        if (!this._checkedNightStepActions.has(stepCheckKey)) {
          this._checkedNightStepActions.add(stepCheckKey);
          window.TaaleelahTvRoomSync
            .readMyPartyAction(pgPub.roundId, pgPub.nightStepActionPhase)
            .then((act) => {
              if (!act) return;
              if (pgPub.nightStep === "detective_turn") {
                if (act.ack === true || act.actionType === "inspect_ack") {
                  this._submittedNightSteps.add(stepCheckKey);
                  this._render(true);
                }
              } else {
                this._submittedNightSteps.add(stepCheckKey);
                this._render(true);
              }
            })
            .catch(() => {});
        }
      }

      const meta = data.meta || {};
      const state = data.state || {};
      const buzzer = data.buzzer || {};
      const isHostNow = Boolean(meta.hostId && meta.hostId === this.playerId);

      // مزامنة السؤال الحاسم السري (TV Final Wager — Stage I6)
      if (pgPub && pgPub.gameType === "final_wager" && pgPub.roundId) {
        if (this._fwLastRoundId !== pgPub.roundId) {
          this._fwLastRoundId = pgPub.roundId;
          this._fwWagerInput = "";
          this._fwAnswerInput = "";
          this._fwMyWager = null;
          this._fwMyAnswer = null;
          this._fwSetupOpen = false;
        }
        if (isHostNow) {
          this._syncFinalWagerHostSubs(pgPub.roundId);
        } else if (this._fwHostUnsubs.length > 0) {
          this._clearFinalWagerHostSubs();
        }
        if (
          this.playerRole !== "audience" &&
          this._fwCheckedMyRoundId !== pgPub.roundId &&
          window.TaaleelahTvRoomSync &&
          typeof window.TaaleelahTvRoomSync.readMyPartyAction === "function"
        ) {
          this._fwCheckedMyRoundId = pgPub.roundId;
          const rId = pgPub.roundId;
          Promise.all([
            window.TaaleelahTvRoomSync.readMyPartyAction(rId, "final_wager").catch(() => null),
            window.TaaleelahTvRoomSync.readMyPartyAction(rId, "final_answer").catch(() => null)
          ]).then(([myW, myA]) => {
            let changed = false;
            if (myW && myW.locked) {
              this._fwMyWager = { roundId: rId, amount: Number(myW.amount) || 0, team: myW.team };
              changed = true;
            }
            if (myA && myA.locked) {
              this._fwMyAnswer = { roundId: rId, text: String(myA.text || ""), team: myA.team };
              changed = true;
            }
            if (changed) this._render(true);
          });
        }
      } else if (this._fwHostUnsubs.length > 0) {
        this._clearFinalWagerHostSubs();
      }
      const myLiveRec = data.players && this.playerId ? data.players[this.playerId] : null;
      if (myLiveRec && typeof myLiveRec.title === "string") {
        this.playerTitle = tvjSanitizeTitle(myLiveRec.title);
      }

      if (state.teamNames) {
        if (state.teamNames.A) this.teamANameInput = state.teamNames.A;
        if (state.teamNames.B) this.teamBNameInput = state.teamNames.B;
      }

      if (isHostNow && !prevHost && this.joined) {
        this.statusBanner = "أصبحت مُقدّم الغرفة الآن! الريموت جاهز تحت يدك.";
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
      const pgPub = this.room.partyGame && this.room.partyGame.public;
      const oolScoresSig = pgPub && pgPub.gameType === "out_of_loop"
        ? JSON.stringify(pgPub.playerScores || pgPub.scores || {})
        : "";
      const sig = `${this.roomCode}|${(st.teamScores && st.teamScores.A) || 0}|${(st.teamScores && st.teamScores.B) || 0}|${oolScoresSig}|${Object.keys(this.room.players || {}).length}|${st.updatedAt || 0}|${(pgPub && pgPub.updatedAt) || 0}`;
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

    _syncSoundboardUiState() {
      const box = document.getElementById("tvj-host-soundboard");
      if (!box) return;
      const inCooldown = Date.now() < this.hostSfxCooldownUntil;
      const activeToast = inCooldown ? this.hostSfxToast : "";
      const isMuted = Boolean(this.room && this.room.meta && this.room.meta.tvMuted);
      box.classList.toggle("is-cooldown", inCooldown);
      const statusEl = document.getElementById("tvj-sb-status");
      if (statusEl) {
        statusEl.classList.toggle("is-live", Boolean(activeToast));
        statusEl.classList.toggle("is-muted", !activeToast && isMuted);
        statusEl.textContent = activeToast || (isMuted ? "التلفزيون مكتوم" : "بث فوري");
      }
      box.querySelectorAll("[data-host-sfx]").forEach((btn) => {
        const sfx = btn.dataset.hostSfx || "";
        btn.disabled = inCooldown;
        btn.classList.toggle("is-active", inCooldown && sfx === this.hostSfxActiveType);
      });
    }

    async _handleTriggerHostSfx(sfxType) {
      const hostId = this.room && this.room.meta ? this.room.meta.hostId : "";
      const isHost = Boolean(this.joined && this.playerRole !== "audience" && hostId && hostId === this.playerId);
      if (!isHost) return;
      const item = HOST_SOUNDBOARD_ITEMS.find((x) => x.type === sfxType);
      if (!item) return;
      if (Date.now() < this.hostSfxCooldownUntil) return;

      // لمسة Haptic خفيفة عند الضغط
      try {
        if (window.TaaleelahHaptics && typeof window.TaaleelahHaptics.tap === "function") {
          window.TaaleelahHaptics.tap();
        } else if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(18);
        }
      } catch (_hErr) {}

      this.hostSfxCooldownUntil = Date.now() + HOST_SFX_COOLDOWN_MS;
      this.hostSfxActiveType = item.type;
      this.hostSfxToast = `بث «${item.label}»`;
      this._syncSoundboardUiState();

      if (this._hostSfxCooldownTimer) clearTimeout(this._hostSfxCooldownTimer);
      this._hostSfxCooldownTimer = setTimeout(() => {
        this.hostSfxCooldownUntil = 0;
        this.hostSfxActiveType = "";
        this.hostSfxToast = "";
        this._hostSfxCooldownTimer = null;
        this._syncSoundboardUiState();
      }, HOST_SFX_COOLDOWN_MS);

      const sync = window.TaaleelahTvRoomSync;
      if (sync && typeof sync.triggerHostSfx === "function") {
        sync.triggerHostSfx(item.type).catch(() => {});
      }
      const legacyTvSync = window.TaaleelahTvSync;
      if (
        legacyTvSync &&
        typeof legacyTvSync.isPaired === "function" &&
        legacyTvSync.isPaired() &&
        typeof legacyTvSync.triggerSfx === "function"
      ) {
        legacyTvSync.triggerSfx(item.type).catch(() => {});
      }
    }

    _renderHostSoundboardHtml({ isMuted = false } = {}) {
      const inCooldown = Date.now() < this.hostSfxCooldownUntil;
      const activeToast = inCooldown ? this.hostSfxToast : "";
      const statusText = activeToast || (isMuted ? "التلفزيون مكتوم" : "بث فوري");
      return `
        <section
          id="tvj-host-soundboard"
          class="tvj-card tvj-soundboard-card${this.soundboardOpen ? " is-open" : " is-collapsed"}${inCooldown ? " is-cooldown" : ""}"
          aria-label="لوحة مؤثرات المذيع"
        >
          <button
            type="button"
            id="tvj-btn-toggle-soundboard"
            class="tvj-sb-head-btn"
            aria-expanded="${this.soundboardOpen ? "true" : "false"}"
            aria-controls="tvj-soundboard-body"
          >
            <span class="tvj-sb-head-title tvj-inline-label">
              ${tvjIcon("radio", "tvj-sb-head-ico")}
              <span>لوحة مؤثرات المذيع</span>
            </span>
            <span class="tvj-sb-head-meta">
              <span id="tvj-sb-status" class="tvj-sb-status-pill${activeToast ? " is-live" : isMuted ? " is-muted" : ""}">${escapeHtml(statusText)}</span>
              <span class="tvj-sb-chevron" aria-hidden="true">${tvjIcon(this.soundboardOpen ? "chevron-up" : "chevron-down")}</span>
            </span>
          </button>
          <div id="tvj-soundboard-body" class="tvj-soundboard-grid"${this.soundboardOpen ? "" : " hidden"}>
            ${HOST_SOUNDBOARD_ITEMS.map((item) => {
              const isActive = inCooldown && this.hostSfxActiveType === item.type;
              return `
                <button
                  type="button"
                  class="tvj-sb-btn is-sfx-${escapeHtml(item.type)}${isActive ? " is-active" : ""}"
                  data-host-sfx="${escapeHtml(item.type)}"
                  ${inCooldown ? "disabled" : ""}
                  aria-label="تشغيل مؤثر ${escapeHtml(item.label)}"
                >
                  ${tvjIcon(item.icon, "tvj-sb-ico")}
                  <span class="tvj-sb-label">${escapeHtml(item.label)}</span>
                </button>
              `;
            }).join("")}
          </div>
        </section>
      `;
    }

    async _handleSendReaction(content) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return;
      const res = await sync.sendReaction(content);
      if (!res.ok) {
        if (res.reason === "rate_limited") {
          this.reactionToast = "انتظر لحظة قبل إرسال تفاعل جديد";
          this._render(true);
        } else if (res.reason === "rules_not_published") {
          this.reactionToast = "يرجى نشر قواعد reactions المحدّثة في Firebase Console";
          this._render(true);
        }
        return;
      }
      this.reactionCooldownUntil = Date.now() + (res.cooldownMs || 1600);
      this.reactionToast = `تم إرسال «${content}» إلى الشاشة`;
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
            <span class="tvj-inline-label">${tvjIcon("sparkles")}<span>تفاعل مباشر على الشاشة</span></span>
            ${
              this.reactionToast
                ? `<span class="tvj-rx-feedback">${escapeHtml(this.reactionToast)}</span>`
                : inCooldown
                  ? `<span class="tvj-rx-feedback tvj-inline-label">${tvjIcon("clock")}<span>لحظة...</span></span>`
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
            <span class="tvj-recap-trophy" aria-hidden="true">${tvjIcon("trophy", "tvj-recap-trophy-svg")}</span>
            <h2 class="tvj-recap-title">${summary ? (summary.isDraw ? "تعادل مثير!" : `بطل السهرة: ${escapeHtml(summary.winnerTeamName)}`) : "انتهت الجولة!"}</h2>
            <p class="tvj-recap-sub">بطاقة التتويج جاهزة بمقاس الستوري 9:16 لإنستغرام وتيك توك</p>
          </div>

          ${
            summary && summary.isIndividualMode && Array.isArray(summary.individualRanking) && summary.individualRanking.length > 0
              ? `
                <div class="tvj-ool-recap-ranking" id="tvj-ool-recap-ranking">
                  ${summary.individualRanking
                    .map((pl, idx) => {
                      const rankHtml = idx < 3
                        ? `<span class="tvj-rank-badge is-rank-${idx + 1}">${tvjIcon(idx === 0 ? "trophy" : "medal")}<span>#${idx + 1}</span></span>`
                        : `<span class="tvj-rank-badge">#${idx + 1}</span>`;
                      return `
                        <div class="tvj-ool-rank-row${idx === 0 ? " is-leader" : ""}">
                          <span class="tvj-ool-rank-medal">${rankHtml}</span>
                          <strong class="tvj-ool-rank-name">${escapeHtml(pl.name)}</strong>
                          <span class="tvj-ool-rank-pts">${pl.score} نقطة</span>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              `
              : ""
          }

          ${
            summary
              ? `
                <div class="tvj-awards-list">
                  ${summary.awards
                    .map(
                      (aw) => `
                    <div class="tvj-award-item" style="--aw-accent:${escapeHtml(aw.accent)}">
                      <span class="tvj-award-ico" aria-hidden="true">${tvjIcon("award")}</span>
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
            ${this.recapBusy ? `${tvjIcon("clock")}<span>جاري تجهيز البطاقة...</span>` : `${tvjIcon("camera")}<span>تحميل / مشاركة الستوري</span>`}
          </button>

          ${
            isHost
              ? `<button type="button" id="tvj-btn-back-lobby" class="tvj-btn tvj-btn-secondary">
                  ${tvjIcon("rotate-ccw")}<span>العودة للوبي وبدء جولة جديدة</span>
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
      el.innerHTML = tvjConnMarkup(this.connected);
    }

    _stopTimerLoop() {
      if (this._timerRaf) {
        cancelAnimationFrame(this._timerRaf);
        this._timerRaf = null;
      }
    }

    _getMemoryPreviewInfo(st = null) {
      const s = st || (this.room && this.room.state) || null;
      if (!s || typeof s !== "object") {
        return { isMemory: false, isMemPreview: false, isMemQuestion: false, remSec: 0, totalSec: 15, endsAt: 0 };
      }
      const smart = window.AlMaidanSmartImage;
      const isMemory = Boolean(
        String(s.visualType || "").trim().toLowerCase() === "memory" ||
        (smart &&
          typeof smart.isMemoryQuestion === "function" &&
          smart.isMemoryQuestion(s, { categoryId: s.categoryId, categoryName: s.categoryName }))
      );
      if (!isMemory) {
        return { isMemory: false, isMemPreview: false, isMemQuestion: false, remSec: 0, totalSec: 15, endsAt: 0 };
      }
      const totalSec =
        smart && typeof smart.resolveMemoryPreviewSeconds === "function"
          ? smart.resolveMemoryPreviewSeconds(s)
          : Math.max(15, Number(s.memoryPreviewDurationSec || s.memorySeconds) || 15);
      if (s.showAnswer) {
        return { isMemory: true, isMemPreview: false, isMemQuestion: false, remSec: 0, totalSec, endsAt: 0 };
      }
      if (s.memoryPhase === "viewing") {
        const endsAt = Number(s.memoryPreviewEndsAtServer) || 0;
        const sync = window.TaaleelahTvRoomSync;
        const nowServer = sync ? sync.getServerNow() : Date.now();
        if (endsAt > nowServer) {
          return {
            isMemory: true,
            isMemPreview: true,
            isMemQuestion: false,
            remSec: Math.ceil((endsAt - nowServer) / 1000),
            totalSec,
            endsAt
          };
        }
        return { isMemory: true, isMemPreview: false, isMemQuestion: true, remSec: 0, totalSec, endsAt: 0 };
      }
      return {
        isMemory: true,
        isMemPreview: false,
        isMemQuestion: s.memoryPhase === "question",
        remSec: 0,
        totalSec,
        endsAt: 0
      };
    }

    _getSanitizedVisualQuestion(st) {
      if (!st || typeof st !== "object") {
        return { cleanQuestion: "", mergedHint: "" };
      }
      const smart = window.AlMaidanSmartImage;
      if (smart && typeof smart.splitVisualQuestionCaption === "function") {
        return smart.splitVisualQuestionCaption(st, {
          categoryId: st.categoryId,
          categoryName: st.categoryName
        });
      }
      return {
        cleanQuestion: String(st.questionText || "").trim(),
        mergedHint: String(st.hintText || "").trim()
      };
    }

    _computeRemainingSec(timer) {
      const st = this.room && this.room.state;
      const mem = this._getMemoryPreviewInfo(st);
      if (mem.isMemPreview) return mem.remSec;
      if (!timer || typeof timer !== "object") return 0;
      if (timer.status === "unlimited" || Number(timer.durationSec) === 0) return 0;
      const sync = window.TaaleelahTvRoomSync;
      const nowServer = sync ? sync.getServerNow() : Date.now();
      if (timer.status === "running" && Number(timer.endsAtServer) > 0) {
        return Math.max(0, Math.ceil((Number(timer.endsAtServer) - nowServer) / 1000));
      }
      return Math.max(0, Number(timer.remainingSec ?? timer.durationSec) || 0);
    }

    _syncTimerLoop() {
      this._stopTimerLoop();
      const pubParty = this.room && this.room.partyGame && this.room.partyGame.public;
      const partyEndsAt =
        pubParty && (Number(pubParty.phaseEndsAtServer) || Number(pubParty.endsAtServer));
      const st = this.room && this.room.state;
      const mem = this._getMemoryPreviewInfo(st);
      const timer = st && st.timer;
      const isMemoryLoop = Boolean(!partyEndsAt && mem.isMemPreview && mem.endsAt > 0);
      const targetEndsAt =
        partyEndsAt && partyEndsAt > 0
          ? partyEndsAt
          : isMemoryLoop
            ? mem.endsAt
            : timer && timer.status === "running" && Number(timer.endsAtServer) > 0
              ? Number(timer.endsAtServer)
              : 0;
      if (!targetEndsAt) return;
      const sync = window.TaaleelahTvRoomSync;
      const expectedRoundId = (st && st.roundId) || null;

      const tick = () => {
        const el = document.getElementById("tvj-timer-clock");
        const memSecEl = document.getElementById("tvj-mem-preview-secs");
        if (!el && !memSecEl) {
          this._timerRaf = null;
          return;
        }
        const nowServer = sync ? sync.getServerNow() : Date.now();
        const remMs = Math.max(0, targetEndsAt - nowServer);
        const remSec = Math.ceil(remMs / 1000);
        if (el) {
          el.textContent = formatClock(remSec);
          el.classList.toggle("is-urgent", remSec > 0 && remSec <= (isMemoryLoop ? 3 : 8));
        }
        if (memSecEl) {
          memSecEl.textContent = String(remSec);
        }
        if (remMs > 0) {
          this._timerRaf = requestAnimationFrame(tick);
        } else {
          this._timerRaf = null;
          if (isMemoryLoop) {
            const hostId = this.room && this.room.meta ? this.room.meta.hostId : "";
            const isHost = Boolean(hostId && hostId === this.playerId);
            if (isHost && sync && typeof sync.finishMemoryPreview === "function") {
              sync.finishMemoryPreview({ fromTimer: true, expectedRoundId }).catch(() => {});
            }
            this._render(true);
            this._syncTimerLoop();
          }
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
    _renderTitleChipsHtml({ selectedTitle = "", dataAttr = "data-pick-title", disabled = false } = {}) {
      const titles = tvjGetAvailableTitles();
      const activeTitle = tvjSanitizeTitle(selectedTitle);
      const chips = titles
        .map((t) => {
          const isSel = activeTitle === t.label;
          return `
            <button
              type="button"
              role="radio"
              aria-checked="${isSel ? "true" : "false"}"
              class="tvj-title-chip${t.isEarned ? " is-earned" : ""}${isSel ? " is-selected" : ""}"
              ${dataAttr}="${escapeHtml(t.label)}"
              ${disabled ? "disabled" : ""}
              ${t.hint ? `title="${escapeHtml(t.hint)}"` : ""}
            >
              ${tvjIcon(t.icon || "award", "tvj-title-chip-ico")}
              <span>${escapeHtml(t.label)}</span>
              ${t.isEarned ? `<span class="tvj-title-earned-tag">مكتسب</span>` : ""}
            </button>
          `;
        })
        .join("");

      const isNoneSel = !activeTitle;
      return `
        ${chips}
        <button
          type="button"
          role="radio"
          aria-checked="${isNoneSel ? "true" : "false"}"
          class="tvj-title-chip is-none${isNoneSel ? " is-selected" : ""}"
          ${dataAttr}=""
          ${disabled ? "disabled" : ""}
        >
          ${tvjIcon("x", "tvj-title-chip-ico")}
          <span>بدون لقب</span>
        </button>
      `;
    }

    _renderJoinFormHtml() {
      const activeTitle = tvjSanitizeTitle(this.formTitle);
      const activeTitleMeta = tvjGetTitleMeta(activeTitle);
      return `
        <div class="tvj-shell tvj-join-shell">
          <header class="tvj-topbar tvj-join-topbar">
            <div class="tvj-brand">
              <img
                src="src/assets/brand/logo-comprehensive.webp"
                alt="شعار تعليلة"
                class="tvj-brand-logo"
                width="34"
                height="34"
              />
              <div class="tvj-brand-copy">
                <strong>تعليلة <span>TV</span></strong>
              </div>
            </div>
            <button type="button" id="tvj-btn-close-join" class="tvj-btn tvj-btn-ghost tvj-btn-compact">
              ${tvjIcon(this.standaloneMode ? "home" : "x")}
              <span>${this.standaloneMode ? "الرئيسية" : "إغلاق"}</span>
            </button>
          </header>

          <main class="tvj-card tvj-join-card">
            <div class="tvj-join-brand-head">
              <div class="tvj-join-logo-wrap" aria-hidden="true">
                <img
                  src="src/assets/brand/logo-comprehensive.webp"
                  alt=""
                  class="tvj-join-logo-mark"
                  width="54"
                  height="54"
                />
              </div>
              <div class="tvj-join-title-group">
                <span class="tvj-join-eyebrow">${tvjIcon("tv")}<span>غرفة التلفزيون</span></span>
                <h1 class="tvj-title">دخول الغرفة</h1>
              </div>
            </div>

            ${
              this.statusBanner
                ? `<div class="tvj-alert is-info" role="status">${tvjIcon("info")}<span>${escapeHtml(this.statusBanner)}</span></div>`
                : ""
            }
            ${
              this.errorMsg
                ? `<div class="tvj-alert is-error" role="alert">${tvjIcon("alert-triangle")}<span>${escapeHtml(this.errorMsg)}</span></div>`
                : ""
            }

            <form id="tvj-join-form" class="tvj-form" novalidate>
              <div class="tvj-field">
                <label for="tvj-code-input" class="tvj-inline-label">
                  ${tvjIcon("key")}
                  <span>رمز الغرفة</span>
                </label>
                <input
                  type="text"
                  id="tvj-code-input"
                  class="tvj-input tvj-code-input"
                  dir="ltr"
                  inputmode="text"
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
                <label for="tvj-name-input" class="tvj-inline-label">
                  ${tvjIcon("user")}
                  <span>اسم اللاعب</span>
                </label>
                <input
                  type="text"
                  id="tvj-name-input"
                  class="tvj-input"
                  maxlength="24"
                  autocomplete="nickname"
                  placeholder="اكتب اسمك"
                  value="${escapeHtml(this.formName)}"
                  ${this.busy ? "disabled" : ""}
                  required
                />
              </div>

              <div class="tvj-field">
                <div class="tvj-title-field-head">
                  <span class="tvj-field-label tvj-inline-label">
                    ${tvjIcon("award")}
                    <span>لقب اللاعب</span>
                  </span>
                  <span id="tvj-title-preview-pill" class="tvj-title-preview-pill${activeTitle ? (activeTitleMeta.isEarned ? " is-earned" : "") : " is-empty"}">
                    ${
                      activeTitle
                        ? `${tvjIcon(activeTitleMeta.icon || "award", "tvj-title-chip-ico")}<span>${escapeHtml(activeTitle)}</span>`
                        : `<span>بدون لقب</span>`
                    }
                  </span>
                </div>
                <div class="tvj-title-picker" role="radiogroup" aria-label="اختيار لقب اللاعب الظاهر على التلفزيون">
                  ${this._renderTitleChipsHtml({ selectedTitle: activeTitle, dataAttr: "data-pick-title", disabled: this.busy })}
                </div>
              </div>

              <div class="tvj-field">
                <span class="tvj-field-label tvj-inline-label">
                  ${tvjIcon("users")}
                  <span>الفريق أو المشاهدة</span>
                </span>
                <div class="tvj-team-picker" role="radiogroup" aria-label="اختيار الفريق أو الجمهور">
                  <button
                    type="button"
                    class="tvj-team-opt is-team-a${this.formRole === "player" && this.formTeam === "A" ? " is-selected" : ""}"
                    data-pick-team="A"
                    ${this.busy ? "disabled" : ""}
                  >
                    ${tvjTeamDot("A")}
                    <strong>الفريق الأول</strong>
                  </button>
                  <button
                    type="button"
                    class="tvj-team-opt is-team-b${this.formRole === "player" && this.formTeam === "B" ? " is-selected" : ""}"
                    data-pick-team="B"
                    ${this.busy ? "disabled" : ""}
                  >
                    ${tvjTeamDot("B")}
                    <strong>الفريق الثاني</strong>
                  </button>
                  <button
                    type="button"
                    id="tvj-pick-audience"
                    class="tvj-team-opt is-audience${this.formRole === "audience" ? " is-selected" : ""}"
                    data-pick-role="audience"
                    ${this.busy ? "disabled" : ""}
                  >
                    ${tvjIcon("eye")}
                    <strong>جمهور (مشاهدة وتفاعل)</strong>
                  </button>
                </div>
              </div>

              <button type="submit" id="tvj-submit-join" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this.busy ? "disabled" : ""}>
                ${
                  this.busy
                    ? `${tvjIcon("clock")}<span>جاري الدخول...</span>`
                    : `${tvjIcon("arrow-left")}<span>دخول الغرفة</span>`
                }
              </button>
            </form>
          </main>
        </div>
      `;
    }

    /* =========================================================
       2) ريموت المُقدّم الذكي (Host Controller)
       ========================================================= */
    _renderSubcategoryPickerHtml({
      items = [],
      allItems = null,
      selectedIds = [],
      searchQuery = "",
      scope = "quiz",
      label = "الفئات الفرعية",
      mode = "chips",
      maxSelect = 0
    }) {
      const sync = window.TaaleelahTvRoomSync;
      const norm = sync && typeof sync.normalizeArabicText === "function"
        ? sync.normalizeArabicText
        : (s) => String(s || "").toLowerCase().trim();
      const q = norm(searchQuery);
      const selectedSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
      const searchPool = q && Array.isArray(allItems) && allItems.length > 0 ? allItems : items;
      const filtered = q
        ? searchPool.filter((it) => norm(`${it.name || ""} ${it.groupLabel || ""} ${it.description || ""}`).includes(q))
        : items;
      const selectedCount = selectedSet.size;
      const hasMax = Number(maxSelect) > 0;
      const totalAvailable = Array.isArray(allItems) && allItems.length > 0 ? allItems.length : items.length;
      const countPillText = hasMax
        ? `تم اختيار ${selectedCount} / ${maxSelect} فئات`
        : selectedCount > 0
          ? `تم اختيار ${selectedCount} فئات فرعية`
          : `الكل (${totalAvailable}) • سحب عشوائي`;

      return `
        <div class="tvj-subcat-box${mode === "cards" ? " is-cards-mode" : ""}" data-subcat-scope="${escapeHtml(scope)}" data-total-available="${totalAvailable}">
          <div class="tvj-subcat-head">
            <span class="tvj-field-label tvj-inline-label">${tvjIcon("layers")}<span>${escapeHtml(label)}</span></span>
            <span id="tvj-subcat-count-pill" class="tvj-pill${selectedCount > 0 ? " is-gold" : ""}">
              ${countPillText}
            </span>
          </div>
          <div class="tvj-subcat-toolbar">
            <input
              type="search"
              id="tvj-subcat-search"
              class="tvj-input tvj-subcat-search-input"
              placeholder="${mode === "cards" ? "ابحث بالاسم (مثل: عمّان، أحمد حلمي، دوري)..." : "ابحث في الفئات الفرعية..."}"
              value="${escapeHtml(searchQuery)}"
              autocomplete="off"
            />
            ${
              hasMax
                ? `<button type="button" id="tvj-subcat-random-fill" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-subcat-scope="${escapeHtml(scope)}" data-max-select="${maxSelect}">
                    ${tvjIcon("dices")}<span>كمّلها ${maxSelect}</span>
                  </button>`
                : `<button type="button" id="tvj-subcat-select-all" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-subcat-scope="${escapeHtml(scope)}">
                    ${tvjIcon("check-circle")}<span>تحديد الكل</span>
                  </button>`
            }
            <button type="button" id="tvj-subcat-clear-all" class="tvj-btn tvj-btn-ghost tvj-btn-compact" data-subcat-scope="${escapeHtml(scope)}">
              ${tvjIcon("x")}<span>إلغاء</span>
            </button>
          </div>
          ${
            mode === "cards"
              ? `
                <div id="tvj-cat-cards-grid" class="tvj-cat-cards-grid" role="group" aria-label="بطاقات الفئات الفرعية">
                  ${
                    filtered.length === 0
                      ? `<p class="tvj-empty-note">لا توجد فئات فرعية مطابقة للبحث.</p>`
                      : filtered
                          .map((it) => {
                            const isSel = selectedSet.has(it.id);
                            const selDisabled = hasMax && !isSel && selectedCount >= maxSelect;
                            const countVal = Number(it.questionsCount || it.wordsCount) || 0;
                            const coverSrc = it.coverUrl || "src/assets/brand/default-card-cover.webp";
                            return `
                              <button
                                type="button"
                                class="tvj-cat-card${isSel ? " is-selected" : ""}${selDisabled ? " is-limit-reached" : ""}"
                                data-toggle-subcat="${escapeHtml(it.id)}"
                                data-subcat-scope="${escapeHtml(scope)}"
                                data-max-select="${maxSelect}"
                                aria-pressed="${isSel ? "true" : "false"}"
                                style="--cat-accent:${escapeHtml(it.color || "#38bdf8")}"
                              >
                                <div class="tvj-cat-card-media">
                                  <img
                                    class="tvj-cat-card-img"
                                    src="${escapeHtml(coverSrc)}"
                                    alt="${escapeHtml(it.name)}"
                                    loading="lazy"
                                    decoding="async"
                                  />
                                  <div class="tvj-cat-card-scrim" aria-hidden="true"></div>
                                  ${isSel ? `<span class="tvj-cat-card-check" aria-hidden="true">✓ مختارة</span>` : ""}
                                  <span class="tvj-cat-card-group-tag">${escapeHtml(it.groupLabel || "")}</span>
                                </div>
                                <div class="tvj-cat-card-body">
                                  <strong class="tvj-cat-card-title">${escapeHtml(it.name)}</strong>
                                  ${countVal > 0 ? `<small class="tvj-cat-card-count">${countVal} سؤال</small>` : ""}
                                </div>
                              </button>
                            `;
                          })
                          .join("")
                  }
                </div>
              `
              : `
                <div class="tvj-subcat-chips-grid" role="group" aria-label="قائمة الفئات الفرعية">
                  ${
                    filtered.length === 0
                      ? `<p class="tvj-empty-note">لا توجد فئات فرعية مطابقة للبحث.</p>`
                      : filtered
                          .map((it) => {
                            const isSel = selectedSet.has(it.id);
                            const countVal = Number(it.questionsCount || it.wordsCount) || 0;
                            return `
                              <button
                                type="button"
                                class="tvj-subcat-chip${isSel ? " is-selected" : ""}"
                                data-toggle-subcat="${escapeHtml(it.id)}"
                                data-subcat-scope="${escapeHtml(scope)}"
                                aria-pressed="${isSel ? "true" : "false"}"
                              >
                                <span class="tvj-subcat-ico">${isSel ? tvjIcon("check-circle") : tvjIcon("layers")}</span>
                                <span class="tvj-subcat-name">${escapeHtml(it.name)}</span>
                                ${countVal > 0 ? `<small class="tvj-subcat-num">(${countVal})</small>` : ""}
                              </button>
                            `;
                          })
                          .join("")
                  }
                </div>
              `
          }
        </div>
      `;
    }

    _renderOutOfLoopScoreboardCardHtml(pub, players, { allowEdit = false } = {}) {
      const scoresObj = (pub && (pub.playerScores || pub.scores)) || {};
      const activePlayers = (Array.isArray(players) ? players : []).filter((p) => p && p.role !== "audience");
      const ranked = activePlayers
        .map((p) => ({
          id: p.id,
          name: p.name,
          score: Number(scoresObj[p.id]) || 0,
          isSelf: p.id === this.playerId
        }))
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ar"));

      return `
        <section id="tvj-ool-player-scores" class="tvj-card tvj-ool-scores-card" aria-label="لوحة النقاط الفردية للاعبين">
          <div class="tvj-section-head-inline">
            <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("trophy")}<span>الترتيب الفردي للاعبين</span></h3>
            <span class="tvj-pill is-gold">نقاط فردية لكل لاعب</span>
          </div>
          <div class="tvj-ool-scores-list">
            ${
              ranked.length === 0
                ? `<p class="tvj-empty-note">لا يوجد لاعبون بعد...</p>`
                : ranked
                    .map((pl, idx) => {
                      const rankBadge = idx < 3
                        ? `<span class="tvj-rank-badge is-rank-${idx + 1}">${tvjIcon(idx === 0 ? "trophy" : "medal")}<span>#${idx + 1}</span></span>`
                        : `<span class="tvj-rank-badge">#${idx + 1}</span>`;
                      return `
                        <div class="tvj-ool-player-row${idx === 0 && pl.score > 0 ? " is-leader" : ""}${pl.isSelf ? " is-self" : ""}" data-ool-player-id="${escapeHtml(pl.id)}">
                          <div class="tvj-ool-player-left">
                            <span class="tvj-ool-rank-medal">${rankBadge}</span>
                            <strong class="tvj-ool-player-name">${escapeHtml(pl.name)}${pl.isSelf ? " (أنت)" : ""}</strong>
                          </div>
                          <div class="tvj-ool-player-right">
                            <strong class="tvj-ool-player-pts">${pl.score}</strong>
                            ${
                              allowEdit
                                ? `
                                  <div class="tvj-score-steppers">
                                    <button type="button" class="tvj-mini-step" data-ool-score-player="${escapeHtml(pl.id)}" data-ool-score-delta="100" aria-label="إضافة 100 نقطة لـ ${escapeHtml(pl.name)}">+100</button>
                                    <button type="button" class="tvj-mini-step" data-ool-score-player="${escapeHtml(pl.id)}" data-ool-score-delta="-100" aria-label="خصم 100 نقطة من ${escapeHtml(pl.name)}">-100</button>
                                  </div>
                                `
                                : ""
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        </section>
      `;
    }

    _renderCulturalBoardRemoteHtml(st, buzzer, teamNames, isMuted, remSec, isTimerRunning) {
      const board = st && st.board;
      if (!board || !Array.isArray(board.columns)) return "";
      const activeTeam = Number(board.activeTeam) === 2 ? 2 : 1;
      const activeTeamName = activeTeam === 2 ? (teamNames.B || "الفريق الثاني") : (teamNames.A || "الفريق الأول");
      const lifelines = board.lifelines || {
        team1: { double2x: true, swapQuestion: true },
        team2: { double2x: true, swapQuestion: true }
      };
      const curLife = activeTeam === 2 ? (lifelines.team2 || {}) : (lifelines.team1 || {});
      const canDouble = curLife.double2x !== false && !board.doubleActiveForCurrent;
      const canSwap = curLife.swapQuestion !== false && board.view === "question";
      const totalTiles = Number(board.totalTiles) || board.columns.reduce((acc, c) => acc + ((c.tiles && c.tiles.length) || 0), 0);
      const remainingTiles = Number.isFinite(Number(board.remainingTiles)) ? Number(board.remainingTiles) : totalTiles;
      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      const blockedCount = buzzer.blockedPlayerIds ? Object.keys(buzzer.blockedPlayerIds).length : 0;
      const reactionMs =
        hasWinner && Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;

      if (board.view === "question") {
        const effectivePts = Number(st.questionPoints) || 200;
        const basePts = Number(st.baseQuestionPoints || (board.activeTile && board.activeTile.points)) || effectivePts;
        const isDouble = Boolean(st.doubleActive || board.doubleActiveForCurrent);
        const memInfo = this._getMemoryPreviewInfo(st);
        const visSplit = this._getSanitizedVisualQuestion(st);
        const effHint = visSplit.mergedHint || st.hintText || "";
        return `
          <section class="tvj-card tvj-board-turn-strip">
            <div class="tvj-section-head-inline">
              <span class="tvj-pill is-gold">${tvjIcon("target")}<span>الدور الآن:</span> ${tvjTeamDot(activeTeam === 2 ? "B" : "A")}<span>${escapeHtml(activeTeamName)}</span></span>
              <span class="tvj-pill">متبقي ${remainingTiles} / ${totalTiles}</span>
            </div>
            ${isDouble ? `<div class="tvj-alert is-warn">${tvjIcon("zap")}<span>مضاعفة النقاط 2x مفعّلة لهذا السؤال (${effectivePts} نقطة)</span></div>` : ""}
          </section>

          ${
            hasWinner && !memInfo.isMemPreview
              ? `
                <section class="tvj-card tvj-buzzer-judge-card is-team-${buzzer.winnerTeam === "B" ? "b" : "a"}" role="alert">
                  <div class="tvj-judge-header">
                    <span class="tvj-judge-bell" aria-hidden="true">${tvjIcon("bell", "tvj-judge-bell-svg")}</span>
                    <div>
                      <div class="tvj-judge-eyebrow">صاحب أسرع جرس!</div>
                      <strong class="tvj-judge-winner">${escapeHtml(buzzer.winnerName || "لاعب")}</strong>
                      <span class="tvj-judge-team">
                        ${tvjTeamDot(buzzer.winnerTeam)} ${escapeHtml(buzzer.winnerTeam === "B" ? teamNames.B : teamNames.A)}
                        ${reactionMs ? ` • ${tvjIcon("timer")} ${reactionMs}ms` : ""}
                      </span>
                    </div>
                  </div>
                  <div class="tvj-judge-actions">
                    <button type="button" id="tvj-btn-judge-correct" class="tvj-btn tvj-btn-success tvj-btn-lg">
                      ${tvjIcon("check-circle")}<span>إجابة صحيحة (+${effectivePts})</span>
                    </button>
                    <button type="button" id="tvj-btn-judge-wrong" class="tvj-btn tvj-btn-danger tvj-btn-lg">
                      ${tvjIcon("x-circle")}<span>إجابة خاطئة (إعادة فتح الجرس)</span>
                    </button>
                  </div>
                </section>
              `
              : ""
          }

          <!-- معاينة السؤال والإجابة السرية للمُقدّم -->
          <section id="tvj-host-board-q-card" class="tvj-card tvj-host-q-card">
            <div class="tvj-q-meta-row">
              <span class="tvj-pill">${tvjIcon("target")}<span>${escapeHtml(st.categoryName || "")}</span></span>
              <span class="tvj-pill is-gold">${effectivePts} نقطة${isDouble ? ` (2× ${basePts})` : ""}</span>
              <button type="button" class="qrep-trigger-btn is-compact" data-tvj-report-q="trivia" title="تبليغ عن خطأ بالسؤال">${tvjIcon("flag")}<span>تبليغ عن خطأ</span></button>
            </div>
            ${
              memInfo.isMemPreview
                ? `
                  <div class="tvj-memory-wait-card">
                    <p class="tvj-memory-wait-title">${tvjIcon("eye")} ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة (<strong id="tvj-mem-preview-secs">${memInfo.remSec}</strong> ث)</p>
                    <button type="button" id="tvj-btn-skip-memory-preview" class="tvj-btn tvj-btn-secondary tvj-btn-compact">
                      ${tvjIcon("skip-forward")}<span>أنا جاهز / تخطي المعاينة</span>
                    </button>
                  </div>
                `
                : `
                  ${memInfo.isMemQuestion ? `<div class="tvj-alert is-info">${tvjIcon("brain")}<span>انتهى وقت المعاينة — أجب من ذاكرتك</span></div>` : ""}
                  <p class="tvj-q-text">${escapeHtml(visSplit.cleanQuestion || st.questionText || "")}</p>
                `
            }
            <div class="tvj-host-secret-box">
              <div class="tvj-secret-row">
                <span class="tvj-secret-label tvj-inline-label">${tvjIcon("lock")}<span>الإجابة (للمُقدّم فقط):</span></span>
                <strong class="tvj-secret-answer">${escapeHtml(st.answerText || "—")}</strong>
              </div>
              ${
                effHint
                  ? `<div class="tvj-secret-row is-hint">
                      <span class="tvj-secret-label tvj-inline-label">${tvjIcon("lightbulb")}<span>التلميح:</span></span>
                      <span>${escapeHtml(effHint)}</span>
                    </div>`
                  : ""
              }
              ${
                st.explanationText
                  ? `<div class="tvj-secret-row">
                      <span class="tvj-secret-label tvj-inline-label">${tvjIcon("book-open")}<span>معلومة:</span></span>
                      <span>${escapeHtml(st.explanationText)}</span>
                    </div>`
                  : ""
              }
            </div>
          </section>

          <!-- احتساب النقاط والعودة للوحة -->
          <section class="tvj-card tvj-controls-card">
            <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("trophy")}<span>احتساب النقاط وإغلاق الخانة</span></h3>
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-board-award-a" class="tvj-btn tvj-btn-success" data-board-award="A">
                ${tvjTeamDot("A")}<span>${escapeHtml(teamNames.A || "الفريق الأول")} (+${effectivePts})</span>
              </button>
              <button type="button" id="tvj-btn-board-award-b" class="tvj-btn tvj-btn-amber" data-board-award="B">
                ${tvjTeamDot("B")}<span>${escapeHtml(teamNames.B || "الفريق الثاني")} (+${effectivePts})</span>
              </button>
            </div>
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-board-award-none" class="tvj-btn tvj-btn-secondary" data-board-award="none">
                ${tvjIcon("ban")}<span>لا أحد • العودة للوحة</span>
              </button>
              <button type="button" id="tvj-btn-board-return-unused" class="tvj-btn tvj-btn-ghost">
                ${tvjIcon("undo-2")}<span>رجوع بدون استهلاك</span>
              </button>
            </div>
          </section>

          <!-- التلميح والإجابة ووسائل المساعدة -->
          <section class="tvj-card tvj-controls-card">
            <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("sliders")}<span>التحكم بالسؤال ووسائل المساعدة</span></h3>
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-toggle-hint" class="tvj-btn ${st.showHint ? "tvj-btn-amber" : "tvj-btn-secondary"}" ${memInfo.isMemPreview ? "disabled" : ""}>
                ${st.showHint ? `${tvjIcon("eye-off")}<span>إخفاء التلميح</span>` : `${tvjIcon("lightbulb")}<span>كشف التلميح</span>`}
              </button>
              <button type="button" id="tvj-btn-toggle-answer" class="tvj-btn ${st.showAnswer ? "tvj-btn-success" : "tvj-btn-secondary"}" ${memInfo.isMemPreview ? "disabled" : ""}>
                ${st.showAnswer ? `${tvjIcon("eye-off")}<span>إخفاء الإجابة</span>` : `${tvjIcon("check-circle")}<span>إظهار الإجابة</span>`}
              </button>
              <button type="button" id="tvj-btn-board-double2x" class="tvj-btn tvj-btn-gold" ${canDouble ? "" : "disabled"}>
                ${tvjIcon("zap")}<span>${board.doubleActiveForCurrent ? "2x مفعّلة الآن" : curLife.double2x === false ? "2x مستخدمة" : "تفعيل 2x"}</span>
              </button>
              <button type="button" id="tvj-btn-board-swap" class="tvj-btn tvj-btn-secondary" ${canSwap ? "" : "disabled"}>
                ${tvjIcon("refresh-cw")}<span>${curLife.swapQuestion === false ? "تبديل مستخدم" : "تبديل السؤال"}</span>
              </button>
            </div>
          </section>

          <!-- التحكم بالجرس وصوت التلفزيون -->
          <section class="tvj-card tvj-controls-card">
            <div class="tvj-section-head-inline">
              <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("bell")}<span>الجرس والصوت</span></h3>
              ${blockedCount > 0 ? `<span class="tvj-pill is-danger-soft">${tvjIcon("ban")}<span>مستبعدون: ${blockedCount}</span></span>` : ""}
            </div>
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-toggle-buzzer" class="tvj-btn ${buzzer.open && !buzzer.locked ? "tvj-btn-danger" : "tvj-btn-success"}" ${memInfo.isMemPreview ? "disabled" : ""}>
                ${memInfo.isMemPreview ? `${tvjIcon("eye")}<span>الجرس مقفل أثناء المعاينة</span>` : buzzer.open && !buzzer.locked ? `${tvjIcon("lock")}<span>إغلاق الجرس</span>` : `${tvjIcon("bell")}<span>فتح الجرس</span>`}
              </button>
              <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
              </button>
            </div>
          </section>

          <!-- التحكم بالمؤقت المتزامن -->
          <section class="tvj-card tvj-controls-card">
            <div class="tvj-timer-head">
              <h3 class="tvj-section-subtitle tvj-inline-label">${memInfo.isMemPreview ? `${tvjIcon("eye")}<span>عدّاد معاينة المشهد</span>` : `${tvjIcon("timer")}<span>المؤقت المتزامن</span>`}</h3>
              <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= (memInfo.isMemPreview ? 3 : 8) ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <div class="tvj-ctrl-grid-3">
              <button type="button" id="tvj-btn-timer-toggle" class="tvj-btn ${isTimerRunning ? "tvj-btn-amber" : "tvj-btn-primary"}" ${memInfo.isMemPreview ? "disabled" : ""}>
                ${isTimerRunning ? `${tvjIcon("pause")}<span>إيقاف مؤقت</span>` : `${tvjIcon("play")}<span>تشغيل</span>`}
              </button>
              <button type="button" id="tvj-btn-timer-reset" class="tvj-btn tvj-btn-secondary" ${memInfo.isMemPreview ? "disabled" : ""}>
                ${tvjIcon("rotate-ccw")}<span>إعادة التوقيت</span>
              </button>
              <button type="button" id="tvj-btn-end-round" class="tvj-btn tvj-btn-danger-ghost">
                ${tvjIcon("trophy")}<span>إنهاء وإعلان النتائج</span>
              </button>
            </div>
          </section>
        `;
      }

      // شاشة اللوحة التفاعلية على ريموت المُقدّم (اختيار الخانة المطلوبة 200 / 400 / 600)
      return `
        <section id="tvj-board-turn-bar" class="tvj-card tvj-board-turn-strip">
          <div class="tvj-section-head-inline">
            <span class="tvj-pill is-gold">${tvjIcon("target")}<span>الدور الآن:</span> ${tvjTeamDot(activeTeam === 2 ? "B" : "A")}<span>${escapeHtml(activeTeamName)}</span></span>
            <span id="tvj-board-remaining-pill" class="tvj-pill">متبقي ${remainingTiles} / ${totalTiles}</span>
          </div>
          <div class="tvj-ctrl-grid-2">
            <button type="button" id="tvj-btn-board-double2x" class="tvj-btn tvj-btn-gold" ${canDouble ? "" : "disabled"}>
              ${tvjIcon("zap")}<span>${board.doubleActiveForCurrent ? "2x جاهزة للخانة التالية!" : curLife.double2x === false ? "2x مستخدمة" : "تجهيز 2x للدور"}</span>
            </button>
            <button type="button" id="tvj-btn-board-switch-turn" class="tvj-btn tvj-btn-secondary" data-switch-team="${activeTeam === 1 ? 2 : 1}">
              ${tvjIcon("repeat")}<span>تبديل الدور للفريق ${activeTeam === 1 ? "الثاني" : "الأول"}</span>
            </button>
          </div>
        </section>

        <section id="tvj-cultural-board-card" class="tvj-card tvj-cultural-board-card">
          <div class="tvj-section-head-inline">
            <h2 class="tvj-section-title tvj-inline-label">${tvjIcon("target")}<span>لوحة التحدي الثقافي — اضغط على الخانة المطلوبة</span></h2>
          </div>
          <div class="tvj-board-columns-grid">
            ${board.columns
              .map((col, cIdx) => {
                const tiles = Array.isArray(col.tiles) ? col.tiles : [];
                const colRem = tiles.filter((t) => t && !t.used).length;
                const coverSrc = col.coverUrl || "src/assets/brand/default-card-cover.webp";
                return `
                  <div class="tvj-board-col-card" data-board-col-idx="${cIdx}" data-category-id="${escapeHtml(col.categoryId)}">
                    <div class="tvj-board-col-head">
                      <img class="tvj-cat-card-img tvj-board-col-thumb" src="${escapeHtml(coverSrc)}" alt="${escapeHtml(col.categoryName)}" loading="lazy" decoding="async" />
                      <div class="tvj-board-col-meta">
                        <strong>${escapeHtml(col.categoryName)}</strong>
                        <small>${colRem}/${tiles.length} متبقي</small>
                      </div>
                    </div>
                    <div class="tvj-board-tiles-grid">
                      ${tiles
                        .map((tile, tIdx) => {
                          const pts = Number(tile.points) || 200;
                          const ptsCls = pts >= 600 ? "is-pts-600" : pts >= 400 ? "is-pts-400" : "is-pts-200";
                          const isUsed = Boolean(tile.used);
                          return `
                            <button
                              type="button"
                              class="tvj-board-tile-btn ${ptsCls}${isUsed ? " is-used" : ""}"
                              data-board-col="${cIdx}"
                              data-board-tile="${tIdx}"
                              data-board-points="${pts}"
                              data-board-cat="${escapeHtml(col.categoryId)}"
                              ${isUsed || this._boardBusy ? "disabled" : ""}
                              aria-label="${escapeHtml(col.categoryName)} ${pts} نقطة${isUsed ? " (مُستخدمة)" : ""}"
                            >
                              ${isUsed ? tvjIcon("check") : pts}
                            </button>
                          `;
                        })
                        .join("")}
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>

        <section class="tvj-card tvj-controls-card">
          ${this._renderFinalWagerLauncherTriggerBtnHtml()}
          <div class="tvj-ctrl-grid-2">
            <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
              ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
            </button>
            <button type="button" id="tvj-btn-end-round" class="tvj-btn tvj-btn-danger-ghost">
              ${tvjIcon("trophy")}<span>إنهاء وإعلان النتائج</span>
            </button>
          </div>
        </section>
      `;
    }

    /* =========================================================
       السؤال الحاسم السري للجميع في غرفة التلفزيون (Stage I6 — Final Wager)
       ========================================================= */
    _clearFinalWagerHostSubs() {
      this._fwHostUnsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_e) {}
      });
      this._fwHostUnsubs = [];
      this._fwHostSubRoundId = "";
      this._fwHostWagers = {};
      this._fwHostAnswers = {};
    }

    _syncFinalWagerHostSubs(roundId) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || typeof sync.subscribeFinalWagerActions !== "function" || !roundId) return;
      if (this._fwHostSubRoundId === roundId && this._fwHostUnsubs.length > 0) return;

      this._clearFinalWagerHostSubs();
      this._fwHostSubRoundId = roundId;

      const uWager = sync.subscribeFinalWagerActions(roundId, "final_wager", (map) => {
        this._fwHostWagers = map && typeof map === "object" ? map : {};
        const byTeam =
          typeof sync.resolveTeamFinalWagerActions === "function"
            ? sync.resolveTeamFinalWagerActions(this._fwHostWagers)
            : { A: null, B: null };
        const nextLocked = {
          A: Boolean(byTeam.A && byTeam.A.locked),
          B: Boolean(byTeam.B && byTeam.B.locked)
        };
        const pub = this.room && this.room.partyGame && this.room.partyGame.public;
        if (pub && pub.gameType === "final_wager" && pub.roundId === roundId) {
          const cur = pub.lockedTeams || {};
          if (Boolean(cur.A) !== nextLocked.A || Boolean(cur.B) !== nextLocked.B) {
            sync.updateFinalWagerPublic({ lockedTeams: nextLocked }).catch(() => {});
          }
        }
        this._render(false);
      });

      const uAnswer = sync.subscribeFinalWagerActions(roundId, "final_answer", (map) => {
        this._fwHostAnswers = map && typeof map === "object" ? map : {};
        const byTeam =
          typeof sync.resolveTeamFinalWagerActions === "function"
            ? sync.resolveTeamFinalWagerActions(this._fwHostAnswers)
            : { A: null, B: null };
        const nextAnswered = {
          A: Boolean(byTeam.A && byTeam.A.locked),
          B: Boolean(byTeam.B && byTeam.B.locked)
        };
        const pub = this.room && this.room.partyGame && this.room.partyGame.public;
        if (pub && pub.gameType === "final_wager" && pub.roundId === roundId) {
          const cur = pub.answeredTeams || {};
          if (Boolean(cur.A) !== nextAnswered.A || Boolean(cur.B) !== nextAnswered.B) {
            sync.updateFinalWagerPublic({ answeredTeams: nextAnswered }).catch(() => {});
          }
        }
        this._render(false);
      });

      this._fwHostUnsubs.push(uWager, uAnswer);
    }

    _getFinalWagerTeamStatus(pub) {
      const players = (this.room && this.room.players) || {};
      const acted = (pub && pub.actedPlayerIds) || {};
      const voted = (pub && pub.votedPlayerIds) || {};
      const locked = {
        A: Boolean(pub && pub.lockedTeams && pub.lockedTeams.A),
        B: Boolean(pub && pub.lockedTeams && pub.lockedTeams.B)
      };
      const answered = {
        A: Boolean(pub && pub.answeredTeams && pub.answeredTeams.A),
        B: Boolean(pub && pub.answeredTeams && pub.answeredTeams.B)
      };
      Object.keys(acted).forEach((pid) => {
        if (acted[pid] && players[pid] && (players[pid].team === "A" || players[pid].team === "B")) {
          locked[players[pid].team] = true;
        }
      });
      Object.keys(voted).forEach((pid) => {
        if (voted[pid] && players[pid] && (players[pid].team === "A" || players[pid].team === "B")) {
          answered[players[pid].team] = true;
        }
      });
      return { locked, answered };
    }

    _renderFinalWagerLauncherTriggerBtnHtml() {
      return `
        <button type="button" id="tvj-btn-open-fw-setup" class="tvj-btn tvj-fw-launch-btn">
          ${tvjIcon("flame")}<span>السؤال الحاسم السري</span>${tvjIcon("lock")}
        </button>
      `;
    }

    _renderFinalWagerSetupCardHtml() {
      if (!this._fwSetupOpen) return "";
      const sync = window.TaaleelahTvRoomSync;
      const cats =
        sync && typeof sync.getAvailableCategories === "function"
          ? sync.getAvailableCategories().filter((c) => c && c.id && !String(c.id).toLowerCase().startsWith("mgk-"))
          : [];
      const st = (this.room && this.room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const maxA = sync && typeof sync.computeFinalWagerMax === "function" ? sync.computeFinalWagerMax(teamScores.A) : Math.max(Number(teamScores.A) || 0, 600);
      const maxB = sync && typeof sync.computeFinalWagerMax === "function" ? sync.computeFinalWagerMax(teamScores.B) : Math.max(Number(teamScores.B) || 0, 600);

      return `
        <section id="tvj-fw-setup-card" class="tvj-card tvj-fw-setup-card" role="region" aria-label="إعداد السؤال الحاسم السري">
          <div class="tvj-section-head-inline">
            <h2 class="tvj-section-title tvj-inline-label">${tvjIcon("flame")}<span>السؤال الحاسم السري للجميع</span></h2>
            <span class="tvj-pill is-gold">${tvjIcon("lock")}<span>رهان وإجابة سرية</span></span>
          </div>
          <p class="tvj-fw-setup-desc">
            يراهن الفريقان سرياً على هواتفهم في نفس الوقت (الحد الأقصى <strong>${maxA}</strong> لـ ${escapeHtml(teamNames.A)} و<strong>${maxB}</strong> لـ ${escapeHtml(teamNames.B)})، ثم يجيبان خلال 45 ثانية قبل الكشف الدرامي من الأقل نقاطاً للأعلى.
          </p>
          <div class="tvj-field">
            <label for="tvj-fw-cat-select" class="tvj-inline-label">${tvjIcon("book-open")}<span>فئة السؤال الحاسم</span></label>
            <select id="tvj-fw-cat-select" class="tvj-input tvj-select">
              <option value="random"${this._fwSelectedCatId === "random" ? " selected" : ""}>فئة عشوائية من بنك الأسئلة (${cats.length} فئة)</option>
              ${cats
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}"${this._fwSelectedCatId === c.id ? " selected" : ""}>${escapeHtml(c.name)} (${Number(c.count) || 0} سؤال)</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="tvj-ctrl-grid-2">
            <button type="button" id="tvj-btn-start-fw" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
              ${tvjIcon("play")}<span>${this._fwBusy ? "جاري التجهيز..." : "إطلاق السؤال الحاسم"}</span>
            </button>
            <button type="button" id="tvj-btn-cancel-fw" class="tvj-btn tvj-btn-secondary" ${this._fwBusy ? "disabled" : ""}>
              ${tvjIcon("x")}<span>إلغاء</span>
            </button>
          </div>
        </section>
      `;
    }

    _renderFinalWagerHostHtml(pub, isMuted) {
      const sync = window.TaaleelahTvRoomSync;
      const st = (this.room && this.room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const scoresBefore = pub.teamScoresBefore || st.teamScores || { A: 0, B: 0 };
      const status = this._getFinalWagerTeamStatus(pub);
      const bundle = sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
      const hostPriv = (bundle && bundle.hostPrivate) || {};
      const stage = pub.stage || "wager";
      const revealOrder = Array.isArray(pub.revealOrder) && pub.revealOrder.length === 2 ? pub.revealOrder : ["B", "A"];
      const revealStep = Math.max(0, Math.min(2, Number(pub.revealStep) || 0));
      const revealed = pub.revealedResults || {};
      const nowServer = sync ? sync.getServerNow() : Date.now();
      const remSec =
        stage === "question" && Number(pub.endsAtServer) > 0
          ? Math.max(0, Math.ceil((Number(pub.endsAtServer) - nowServer) / 1000))
          : Number(pub.durationSec) || 45;
      const stageLabels = {
        wager: "المرحلة 1 من 3 • الرهان السري",
        question: "المرحلة 2 من 3 • الإجابة السرية المتزامنة",
        reveal: "المرحلة 3 من 3 • الكشف الدرامي",
        done: "اكتمل السؤال الحاسم السري"
      };

      const renderTeamStatusCard = (teamKey, isDone, doneLabel, waitLabel) => `
        <div class="tvj-fw-status-tile is-team-${teamKey === "B" ? "b" : "a"}${isDone ? " is-locked" : ""}">
          <div class="tvj-fw-status-head">
            <span class="tvj-inline-label">${tvjTeamDot(teamKey)}<strong>${escapeHtml(teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول"))}</strong></span>
            <span class="tvj-fw-score-tag">${Number(scoresBefore[teamKey]) || 0} نقطة</span>
          </div>
          <div class="tvj-fw-status-pill${isDone ? " is-done" : " is-wait"}">
            ${isDone ? tvjIcon("lock") : tvjIcon("clock")}
            <span>${escapeHtml(isDone ? doneLabel : waitLabel)}</span>
          </div>
        </div>
      `;

      let stageBodyHtml = "";

      if (stage === "wager") {
        const bothLocked = status.locked.A && status.locked.B;
        stageBodyHtml = `
          <section class="tvj-card tvj-fw-host-stage-card">
            <div class="tvj-fw-cat-banner">
              <span class="tvj-fw-eyebrow">${tvjIcon("target")}<span>فئة السؤال الحاسم</span></span>
              <strong class="tvj-fw-cat-name">${escapeHtml(pub.categoryName || "السؤال الحاسم")}</strong>
            </div>
            <p class="tvj-fw-hint-line">المبالغ سرية ومشفّرة حتى لحظة الكشف — يظهر لك هنا فقط تأكيد القفل.</p>
            <div class="tvj-fw-status-grid">
              ${renderTeamStatusCard("A", status.locked.A, "تم قفل الرهان السري", "يفكّر في رهانه...")}
              ${renderTeamStatusCard("B", status.locked.B, "تم قفل الرهان السري", "يفكّر في رهانه...")}
            </div>
            <button type="button" id="tvj-fw-reveal-question" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
              ${tvjIcon("eye")}<span>${bothLocked ? "الكل جاهز — كشف السؤال الحاسم (45 ث)" : "كشف السؤال الحاسم الآن (45 ث)"}</span>
            </button>
          </section>
        `;
      } else if (stage === "question") {
        const qText = pub.questionText || hostPriv.questionText || "";
        const secretAns = hostPriv.answerText || "";
        const bothAnswered = status.answered.A && status.answered.B;
        stageBodyHtml = `
          <section class="tvj-card tvj-fw-host-stage-card">
            <div class="tvj-timer-head">
              <span class="tvj-pill is-gold">${tvjIcon("target")}<span>${escapeHtml(pub.categoryName || "")}</span></span>
              <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= 8 ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <p class="tvj-q-text">${escapeHtml(qText)}</p>
            <div class="tvj-host-secret-box">
              <div class="tvj-secret-row">
                <span class="tvj-secret-label tvj-inline-label">${tvjIcon("lock")}<span>الإجابة الرسمية (للمُقدّم فقط):</span></span>
                <strong class="tvj-secret-answer">${escapeHtml(secretAns || "—")}</strong>
              </div>
            </div>
            <div class="tvj-fw-status-grid">
              ${renderTeamStatusCard("A", status.answered.A, "تم تسليم الإجابة السرية", "جارٍ كتابة الإجابة...")}
              ${renderTeamStatusCard("B", status.answered.B, "تم تسليم الإجابة السرية", "جارٍ كتابة الإجابة...")}
            </div>
            <button type="button" id="tvj-fw-start-reveal" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
              ${tvjIcon("sparkles")}<span>${bothAnswered ? "الكل سلّم — بدء الكشف الدرامي" : "إنهاء الوقت وبدء الكشف الدرامي"}</span>
            </button>
          </section>
        `;
      } else {
        const officialAns = pub.answerText || hostPriv.answerText || "—";
        const nextTeamKey = revealStep < 2 ? revealOrder[revealStep] : null;
        const nextTeamLabel = nextTeamKey ? teamNames[nextTeamKey] || (nextTeamKey === "B" ? "الفريق الثاني" : "الفريق الأول") : "";

        const finalA = revealed.A && revealed.A.judged ? Number(revealed.A.scoreAfter) : Number(scoresBefore.A) || 0;
        const finalB = revealed.B && revealed.B.judged ? Number(revealed.B.scoreAfter) : Number(scoresBefore.B) || 0;
        const championTitle =
          finalA > finalB
            ? `البطل: ${teamNames.A || "الفريق الأول"} (${finalA} نقطة)`
            : finalB > finalA
              ? `البطل: ${teamNames.B || "الفريق الثاني"} (${finalB} نقطة)`
              : `تعادل مثير (${finalA} - ${finalB})`;

        stageBodyHtml = `
          <section class="tvj-card tvj-fw-host-stage-card">
            <div class="tvj-fw-official-answer-box">
              <span class="tvj-inline-label">${tvjIcon("check-circle")}<span>الإجابة الرسمية الصحيحة</span></span>
              <strong>${escapeHtml(officialAns)}</strong>
            </div>

            ${
              nextTeamKey
                ? `
                  <button type="button" id="tvj-fw-reveal-next" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
                    ${tvjIcon("sparkles")}<span>كشف الفريق التالي: ${escapeHtml(nextTeamLabel)} (${revealStep === 0 ? "الأقل نقاطاً أولاً" : "المتصدر ثانياً"})</span>
                  </button>
                `
                : ""
            }

            <div class="tvj-fw-reveal-list">
              ${revealOrder
                .map((teamKey, idx) => {
                  const tName = teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول");
                  const isRevealed = idx < revealStep && revealed[teamKey];
                  if (!isRevealed) {
                    return `
                      <div class="tvj-fw-host-team-card is-veiled is-team-${teamKey === "B" ? "b" : "a"}">
                        <div class="tvj-fw-host-team-head">
                          <span class="tvj-inline-label">${tvjTeamDot(teamKey)}<strong>${escapeHtml(tName)}</strong></span>
                          <span class="tvj-pill">${tvjIcon("lock")}<span>${idx === 0 ? "الكشف الأول" : "الكشف الثاني"}</span></span>
                        </div>
                        <p class="tvj-fw-veiled-copy">الرهان والإجابة مخفيان حتى تضغط «كشف الفريق التالي».</p>
                      </div>
                    `;
                  }
                  const rec = revealed[teamKey];
                  const wagerVal = Number(rec.wager) || 0;
                  const sBefore = Number(rec.scoreBefore) || 0;
                  const sAfter = Number(rec.scoreAfter ?? sBefore);
                  const judged = rec.judged || null;
                  return `
                    <div class="tvj-fw-host-team-card is-revealed is-team-${teamKey === "B" ? "b" : "a"}${judged === "correct" ? " is-correct" : judged === "wrong" ? " is-wrong" : ""}">
                      <div class="tvj-fw-host-team-head">
                        <span class="tvj-inline-label">${tvjTeamDot(teamKey)}<strong>${escapeHtml(tName)}</strong></span>
                        <span class="tvj-pill is-gold">${tvjIcon("lock")}<span>الرهان: ${wagerVal}</span></span>
                      </div>
                      <div class="tvj-fw-answer-readout">
                        <span class="tvj-fw-answer-lbl">إجابة الفريق:</span>
                        <strong>${escapeHtml(rec.answer || "لم يُرسل إجابة")}</strong>
                      </div>
                      <div class="tvj-fw-score-transition">
                        <span>النقاط: ${sBefore}</span>
                        ${tvjIcon("arrow-left")}
                        <strong>${sAfter}</strong>
                      </div>
                      <div class="tvj-fw-judge-row">
                        <button
                          type="button"
                          class="tvj-btn ${judged === "correct" ? "tvj-btn-success is-chosen" : "tvj-btn-success"}"
                          data-fw-judge-team="${teamKey}"
                          data-fw-verdict="correct"
                          ${this._fwBusy ? "disabled" : ""}
                        >
                          ${tvjIcon("check-circle")}<span>إجابة صحيحة (+${wagerVal})</span>
                        </button>
                        <button
                          type="button"
                          class="tvj-btn ${judged === "wrong" ? "tvj-btn-danger is-chosen" : "tvj-btn-danger"}"
                          data-fw-judge-team="${teamKey}"
                          data-fw-verdict="wrong"
                          ${this._fwBusy ? "disabled" : ""}
                        >
                          ${tvjIcon("x-circle")}<span>إجابة خاطئة (-${wagerVal})</span>
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>

            ${
              stage === "done"
                ? `
                  <div class="tvj-fw-champion-box">
                    ${tvjIcon("trophy")}
                    <strong>${escapeHtml(championTitle)}</strong>
                  </div>
                  <div class="tvj-ctrl-grid-2">
                    <button type="button" id="tvj-fw-finish-recap" class="tvj-btn tvj-btn-primary">
                      ${tvjIcon("award")}<span>شاشة التتويج النهائية</span>
                    </button>
                    <button type="button" id="tvj-fw-clear" class="tvj-btn tvj-btn-secondary">
                      ${tvjIcon("undo-2")}<span>العودة للغرفة</span>
                    </button>
                  </div>
                `
                : ""
            }
          </section>
        `;
      }

      return `
        <section id="tvj-fw-host-shell" class="tvj-card tvj-fw-stage-banner">
          <div class="tvj-section-head-inline">
            <span class="tvj-pill is-gold">${tvjIcon("flame")}<span>السؤال الحاسم السري</span></span>
            <span class="tvj-pill">${escapeHtml(stageLabels[stage] || stageLabels.wager)}</span>
          </div>
        </section>

        ${stageBodyHtml}

        <section class="tvj-card tvj-controls-card">
          <div class="tvj-ctrl-grid-2">
            <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
              ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
            </button>
            ${
              stage !== "done"
                ? `<button type="button" id="tvj-fw-clear" class="tvj-btn tvj-btn-danger-ghost">${tvjIcon("x")}<span>إلغاء السؤال الحاسم</span></button>`
                : `<button type="button" id="tvj-btn-end-round" class="tvj-btn tvj-btn-danger-ghost">${tvjIcon("trophy")}<span>إنهاء الجلسة</span></button>`
            }
          </div>
        </section>
      `;
    }

    _renderFinalWagerPlayerHtml(pub) {
      const sync = window.TaaleelahTvRoomSync;
      const st = (this.room && this.room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const scoresBefore = pub.teamScoresBefore || st.teamScores || { A: 0, B: 0 };
      const myTeam = this.playerTeam === "B" ? "B" : "A";
      const otherTeam = myTeam === "A" ? "B" : "A";
      const myTeamName = teamNames[myTeam] || (myTeam === "B" ? "الفريق الثاني" : "الفريق الأول");
      const otherTeamName = teamNames[otherTeam] || (otherTeam === "B" ? "الفريق الثاني" : "الفريق الأول");
      const myScoreBefore = Number(scoresBefore[myTeam]) || 0;
      const maxWager =
        sync && typeof sync.computeFinalWagerMax === "function"
          ? sync.computeFinalWagerMax(myScoreBefore)
          : Math.max(myScoreBefore, 600);
      const status = this._getFinalWagerTeamStatus(pub);
      const stage = pub.stage || "wager";
      const myWagerLocked = Boolean(
        (this._fwMyWager && this._fwMyWager.roundId === pub.roundId) || status.locked[myTeam]
      );
      const myAnswerLocked = Boolean(
        (this._fwMyAnswer && this._fwMyAnswer.roundId === pub.roundId) || status.answered[myTeam]
      );
      const nowServer = sync ? sync.getServerNow() : Date.now();
      const remSec =
        stage === "question" && Number(pub.endsAtServer) > 0
          ? Math.max(0, Math.ceil((Number(pub.endsAtServer) - nowServer) / 1000))
          : Number(pub.durationSec) || 45;

      if (stage === "wager") {
        const q25 = Math.round(maxWager * 0.25);
        const q50 = Math.round(maxWager * 0.5);
        const curInputVal = this._fwWagerInput !== "" ? this._fwWagerInput : String(q50);
        return `
          <section id="tvj-fw-player-stage" class="tvj-card tvj-fw-player-card">
            <div class="tvj-q-meta-row">
              <span class="tvj-pill is-gold">${tvjIcon("flame")}<span>السؤال الحاسم السري</span></span>
              <span class="tvj-pill">${tvjTeamDot(myTeam)}<span>${escapeHtml(myTeamName)}</span></span>
            </div>
            <div class="tvj-fw-cat-banner">
              <span class="tvj-fw-eyebrow">${tvjIcon("target")}<span>فئة السؤال الحاسم</span></span>
              <strong class="tvj-fw-cat-name">${escapeHtml(pub.categoryName || "السؤال الحاسم")}</strong>
            </div>
            <div class="tvj-fw-meta-strip">
              <span>رصيد فريقك الحالي: <strong>${myScoreBefore}</strong></span>
              <span>الحد الأقصى للرهان: <strong>${maxWager}</strong></span>
            </div>

            ${
              myWagerLocked
                ? `
                  <div id="tvj-fw-wager-locked-box" class="tvj-fw-locked-card">
                    <div class="tvj-fw-locked-ico" aria-hidden="true">${tvjIcon("shield-check", "tvj-fw-locked-svg")}</div>
                    <h3>تم قفل رهان فريقك سرياً!</h3>
                    <p>رهانك محفوظ ومخفي تماماً عن الفريق المنافس وعن التلفزيون حتى لحظة الكشف الدرامي.</p>
                    ${
                      this._fwMyWager && this._fwMyWager.roundId === pub.roundId
                        ? `<span class="tvj-fw-own-secret-pill">${tvjIcon("lock")}<span>رهانك المحفوظ: ${Number(this._fwMyWager.amount) || 0} نقطة</span></span>`
                        : ""
                    }
                  </div>
                `
                : `
                  <div class="tvj-fw-wager-form">
                    <label for="tvj-fw-wager-input" class="tvj-inline-label">${tvjIcon("lock")}<span>أدخل قيمة الرهان السري (0 — ${maxWager})</span></label>
                    <input
                      type="number"
                      id="tvj-fw-wager-input"
                      class="tvj-input tvj-fw-num-input"
                      inputmode="numeric"
                      min="0"
                      max="${maxWager}"
                      step="50"
                      value="${escapeHtml(curInputVal)}"
                      placeholder="0"
                    />
                    <div class="tvj-fw-quick-row" role="group" aria-label="أزرار رهان سريعة">
                      <button type="button" class="tvj-btn tvj-btn-secondary tvj-fw-quick-btn" data-fw-quick-wager="${q25}">25% (${q25})</button>
                      <button type="button" class="tvj-btn tvj-btn-secondary tvj-fw-quick-btn" data-fw-quick-wager="${q50}">50% (${q50})</button>
                      <button type="button" class="tvj-btn tvj-btn-gold tvj-fw-quick-btn" data-fw-quick-wager="${maxWager}">الكل! (${maxWager})</button>
                    </div>
                    <button type="button" id="tvj-fw-lock-wager" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
                      ${tvjIcon("lock")}<span>${this._fwBusy ? "جاري القفل..." : "قفل الرهان السري"}</span>
                    </button>
                  </div>
                `
            }

            <div class="tvj-fw-rival-status">
              <span class="tvj-inline-label">${tvjTeamDot(otherTeam)}<span>${escapeHtml(otherTeamName)}:</span></span>
              <span class="tvj-fw-status-pill${status.locked[otherTeam] ? " is-done" : " is-wait"}">
                ${status.locked[otherTeam] ? tvjIcon("lock") : tvjIcon("clock")}
                <span>${status.locked[otherTeam] ? "قفل رهانه سرياً" : "يفكّر في رهانه..."}</span>
              </span>
            </div>
          </section>
        `;
      }

      if (stage === "question") {
        const curAns = this._fwAnswerInput || "";
        return `
          <section id="tvj-fw-player-stage" class="tvj-card tvj-fw-player-card">
            <div class="tvj-timer-head">
              <span class="tvj-pill is-gold">${tvjIcon("target")}<span>${escapeHtml(pub.categoryName || "")}</span></span>
              <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= 8 ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <p class="tvj-q-text">${escapeHtml(pub.questionText || "")}</p>

            ${
              myAnswerLocked
                ? `
                  <div id="tvj-fw-answer-locked-box" class="tvj-fw-locked-card">
                    <div class="tvj-fw-locked-ico" aria-hidden="true">${tvjIcon("check-circle", "tvj-fw-locked-svg")}</div>
                    <h3>تم تسليم إجابة فريقك سرياً!</h3>
                    <p>إجابتك محفوظة بأمان ولن تظهر للمنافس قبل لحظة الكشف على التلفزيون.</p>
                  </div>
                `
                : `
                  <div class="tvj-fw-answer-form">
                    <div class="tvj-fw-answer-label-row">
                      <label for="tvj-fw-answer-input" class="tvj-inline-label">${tvjIcon("pencil")}<span>إجابة فريقك السرية</span></label>
                      <span id="tvj-fw-char-count" class="tvj-fw-char-count">${curAns.length}/160</span>
                    </div>
                    <textarea
                      id="tvj-fw-answer-input"
                      class="tvj-input tvj-fw-textarea"
                      maxlength="160"
                      rows="3"
                      placeholder="اكتب إجابة فريقك هنا قبل انتهاء الوقت..."
                    >${escapeHtml(curAns)}</textarea>
                    <button type="button" id="tvj-fw-submit-answer" class="tvj-btn tvj-btn-primary tvj-btn-lg" ${this._fwBusy ? "disabled" : ""}>
                      ${tvjIcon("lock")}<span>${this._fwBusy ? "جاري الإرسال..." : "إرسال الإجابة السرية"}</span>
                    </button>
                  </div>
                `
            }

            <div class="tvj-fw-rival-status">
              <span class="tvj-inline-label">${tvjTeamDot(otherTeam)}<span>${escapeHtml(otherTeamName)}:</span></span>
              <span class="tvj-fw-status-pill${status.answered[otherTeam] ? " is-done" : " is-wait"}">
                ${status.answered[otherTeam] ? tvjIcon("check-circle") : tvjIcon("pencil")}
                <span>${status.answered[otherTeam] ? "سلّم إجابته السرية" : "جارٍ الكتابة..."}</span>
              </span>
            </div>
          </section>
        `;
      }

      return this._renderFinalWagerRevealSummaryHtml(pub, { isAudience: false });
    }

    _renderFinalWagerAudienceHtml(pub) {
      const sync = window.TaaleelahTvRoomSync;
      const st = (this.room && this.room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const status = this._getFinalWagerTeamStatus(pub);
      const stage = pub.stage || "wager";
      const nowServer = sync ? sync.getServerNow() : Date.now();
      const remSec =
        stage === "question" && Number(pub.endsAtServer) > 0
          ? Math.max(0, Math.ceil((Number(pub.endsAtServer) - nowServer) / 1000))
          : Number(pub.durationSec) || 45;

      if (stage === "wager") {
        return `
          <section class="tvj-card tvj-fw-player-card">
            <div class="tvj-q-meta-row">
              <span class="tvj-pill is-gold">${tvjIcon("flame")}<span>السؤال الحاسم السري</span></span>
              <span class="tvj-pill">${tvjIcon("eye")}<span>مشاهدة مباشرة</span></span>
            </div>
            <div class="tvj-fw-cat-banner">
              <span class="tvj-fw-eyebrow">${tvjIcon("target")}<span>فئة السؤال الحاسم</span></span>
              <strong class="tvj-fw-cat-name">${escapeHtml(pub.categoryName || "السؤال الحاسم")}</strong>
            </div>
            <p class="tvj-fw-hint-line">الفريقان يحددان رهانهما السري الآن — ترقّب لحظة الكشف على التلفزيون!</p>
            <div class="tvj-fw-status-grid">
              <div class="tvj-fw-status-tile is-team-a${status.locked.A ? " is-locked" : ""}">
                <span class="tvj-inline-label">${tvjTeamDot("A")}<strong>${escapeHtml(teamNames.A || "الفريق الأول")}</strong></span>
                <span class="tvj-fw-status-pill${status.locked.A ? " is-done" : " is-wait"}">
                  ${status.locked.A ? tvjIcon("lock") : tvjIcon("clock")}
                  <span>${status.locked.A ? "تم قفل الرهان السري" : "يفكّر في رهانه..."}</span>
                </span>
              </div>
              <div class="tvj-fw-status-tile is-team-b${status.locked.B ? " is-locked" : ""}">
                <span class="tvj-inline-label">${tvjTeamDot("B")}<strong>${escapeHtml(teamNames.B || "الفريق الثاني")}</strong></span>
                <span class="tvj-fw-status-pill${status.locked.B ? " is-done" : " is-wait"}">
                  ${status.locked.B ? tvjIcon("lock") : tvjIcon("clock")}
                  <span>${status.locked.B ? "تم قفل الرهان السري" : "يفكّر في رهانه..."}</span>
                </span>
              </div>
            </div>
          </section>
        `;
      }

      if (stage === "question") {
        return `
          <section class="tvj-card tvj-fw-player-card">
            <div class="tvj-timer-head">
              <span class="tvj-pill is-gold">${tvjIcon("target")}<span>${escapeHtml(pub.categoryName || "")}</span></span>
              <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= 8 ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <p class="tvj-q-text">${escapeHtml(pub.questionText || "")}</p>
            <div class="tvj-fw-status-grid">
              <div class="tvj-fw-status-tile is-team-a${status.answered.A ? " is-locked" : ""}">
                <span class="tvj-inline-label">${tvjTeamDot("A")}<strong>${escapeHtml(teamNames.A || "الفريق الأول")}</strong></span>
                <span class="tvj-fw-status-pill${status.answered.A ? " is-done" : " is-wait"}">
                  ${status.answered.A ? tvjIcon("check-circle") : tvjIcon("pencil")}
                  <span>${status.answered.A ? "تم تسليم الإجابة" : "جارٍ الكتابة..."}</span>
                </span>
              </div>
              <div class="tvj-fw-status-tile is-team-b${status.answered.B ? " is-locked" : ""}">
                <span class="tvj-inline-label">${tvjTeamDot("B")}<strong>${escapeHtml(teamNames.B || "الفريق الثاني")}</strong></span>
                <span class="tvj-fw-status-pill${status.answered.B ? " is-done" : " is-wait"}">
                  ${status.answered.B ? tvjIcon("check-circle") : tvjIcon("pencil")}
                  <span>${status.answered.B ? "تم تسليم الإجابة" : "جارٍ الكتابة..."}</span>
                </span>
              </div>
            </div>
          </section>
        `;
      }

      return this._renderFinalWagerRevealSummaryHtml(pub, { isAudience: true });
    }

    _renderFinalWagerRevealSummaryHtml(pub, { isAudience = false } = {}) {
      const st = (this.room && this.room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const scoresBefore = pub.teamScoresBefore || st.teamScores || { A: 0, B: 0 };
      const revealOrder = Array.isArray(pub.revealOrder) && pub.revealOrder.length === 2 ? pub.revealOrder : ["B", "A"];
      const revealStep = Math.max(0, Math.min(2, Number(pub.revealStep) || 0));
      const revealed = pub.revealedResults || {};
      const stage = pub.stage || "reveal";

      const finalA = revealed.A && revealed.A.judged ? Number(revealed.A.scoreAfter) : Number(scoresBefore.A) || 0;
      const finalB = revealed.B && revealed.B.judged ? Number(revealed.B.scoreAfter) : Number(scoresBefore.B) || 0;
      const champLabel =
        finalA > finalB
          ? `البطل: ${teamNames.A || "الفريق الأول"} (${finalA} نقطة)`
          : finalB > finalA
            ? `البطل: ${teamNames.B || "الفريق الثاني"} (${finalB} نقطة)`
            : `تعادل مثير (${finalA} - ${finalB})`;

      return `
        <section id="tvj-fw-player-stage" class="tvj-card tvj-fw-player-card">
          <div class="tvj-q-meta-row">
            <span class="tvj-pill is-gold">${tvjIcon("sparkles")}<span>الكشف الدرامي</span></span>
            ${isAudience ? `<span class="tvj-pill">${tvjIcon("eye")}<span>جمهور</span></span>` : ""}
          </div>
          <div class="tvj-fw-official-answer-box">
            <span class="tvj-inline-label">${tvjIcon("check-circle")}<span>الإجابة الصحيحة</span></span>
            <strong>${escapeHtml(pub.answerText || "—")}</strong>
          </div>
          <div class="tvj-fw-reveal-list">
            ${revealOrder
              .map((teamKey, idx) => {
                const tName = teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول");
                const rec = idx < revealStep ? revealed[teamKey] : null;
                if (!rec) {
                  return `
                    <div class="tvj-fw-host-team-card is-veiled is-team-${teamKey === "B" ? "b" : "a"}">
                      <div class="tvj-fw-host-team-head">
                        <span class="tvj-inline-label">${tvjTeamDot(teamKey)}<strong>${escapeHtml(tName)}</strong></span>
                        <span class="tvj-pill">${tvjIcon("lock")}<span>بانتظار الكشف</span></span>
                      </div>
                    </div>
                  `;
                }
                const wagerVal = Number(rec.wager) || 0;
                const sBefore = Number(rec.scoreBefore) || 0;
                const sAfter = Number(rec.scoreAfter ?? sBefore);
                const judged = rec.judged || null;
                return `
                  <div class="tvj-fw-host-team-card is-revealed is-team-${teamKey === "B" ? "b" : "a"}${judged === "correct" ? " is-correct" : judged === "wrong" ? " is-wrong" : ""}">
                    <div class="tvj-fw-host-team-head">
                      <span class="tvj-inline-label">${tvjTeamDot(teamKey)}<strong>${escapeHtml(tName)}</strong></span>
                      <span class="tvj-pill is-gold">${tvjIcon("lock")}<span>الرهان: ${wagerVal}</span></span>
                    </div>
                    <div class="tvj-fw-answer-readout">
                      <span class="tvj-fw-answer-lbl">الإجابة:</span>
                      <strong>${escapeHtml(rec.answer || "لم يُرسل إجابة")}</strong>
                    </div>
                    <div class="tvj-fw-score-transition">
                      <span>${sBefore}</span>
                      ${tvjIcon("arrow-left")}
                      <strong>${sAfter}</strong>
                      ${
                        judged === "correct"
                          ? `<span class="tvj-fw-verdict-chip is-correct">${tvjIcon("check-circle")}<span>+${wagerVal}</span></span>`
                          : judged === "wrong"
                            ? `<span class="tvj-fw-verdict-chip is-wrong">${tvjIcon("x-circle")}<span>-${wagerVal}</span></span>`
                            : `<span class="tvj-fw-verdict-chip is-pending">${tvjIcon("scale")}<span>بانتظار الحكم</span></span>`
                      }
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
          ${
            stage === "done"
              ? `<div class="tvj-fw-champion-box">${tvjIcon("trophy")}<strong>${escapeHtml(champLabel)}</strong></div>`
              : ""
          }
        </section>
      `;
    }

    async _handleStartFinalWager() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || this._fwBusy) return;
      this._fwBusy = true;
      this.errorMsg = "";
      this._render(true);
      try {
        const picked = await sync.pickFinalWagerQuestion({ categoryId: this._fwSelectedCatId || "random" });
        const st = (this.room && this.room.state) || {};
        const teamScoresBefore = st.teamScores || { A: 0, B: 0 };
        const res = await sync.startFinalWagerRound({
          categoryId: picked.categoryId,
          categoryName: picked.categoryName,
          questionId: picked.questionId,
          questionText: picked.questionText,
          answerText: picked.answerText,
          hintText: picked.hintText,
          explanationText: picked.explanationText,
          durationSec: 45,
          teamScoresBefore
        });
        if (res && res.ok) {
          this._fwSetupOpen = false;
          this._fwLastRoundId = res.roundId;
          this._syncFinalWagerHostSubs(res.roundId);
        } else {
          this.errorMsg = "تعذّر إطلاق السؤال الحاسم السري.";
        }
      } catch (err) {
        this.errorMsg = (err && err.message) || "تعذّر إطلاق السؤال الحاسم السري.";
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handleFinalWagerRevealQuestion() {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      this._fwBusy = true;
      this._render(true);
      try {
        const bundle = typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
        const priv = (bundle && bundle.hostPrivate) || {};
        const dur = Number(pub.durationSec) || 45;
        const now = sync.getServerNow();
        await sync.updateFinalWagerPublic({
          stage: "question",
          questionText: priv.questionText || pub.questionText || "",
          endsAtServer: now + dur * 1000,
          sfx: { type: "reveal", ts: now }
        });
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handleFinalWagerStartReveal() {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      this._fwBusy = true;
      this._render(true);
      try {
        const bundle = typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
        const priv = (bundle && bundle.hostPrivate) || {};
        const now = sync.getServerNow();
        await sync.updateFinalWagerPublic({
          stage: "reveal",
          answerText: priv.answerText || "",
          endsAtServer: null,
          revealStep: 0,
          sfx: { type: "vote-reveal", ts: now }
        });
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handleFinalWagerRevealNext() {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      const curStep = Math.max(0, Math.min(2, Number(pub.revealStep) || 0));
      if (curStep >= 2) return;
      this._fwBusy = true;
      this._render(true);
      try {
        const [freshWagers, freshAnswers] = await Promise.all([
          sync.readPartyPhaseActions(pub.roundId, "final_wager").catch(() => ({})),
          sync.readPartyPhaseActions(pub.roundId, "final_answer").catch(() => ({}))
        ]);
        const mergedWagers = { ...(this._fwHostWagers || {}), ...(freshWagers || {}) };
        const mergedAnswers = { ...(this._fwHostAnswers || {}), ...(freshAnswers || {}) };
        const wByTeam = sync.resolveTeamFinalWagerActions(mergedWagers);
        const aByTeam = sync.resolveTeamFinalWagerActions(mergedAnswers);

        const revealOrder = Array.isArray(pub.revealOrder) && pub.revealOrder.length === 2 ? pub.revealOrder : ["B", "A"];
        const targetTeam = revealOrder[curStep];
        const scoresBefore = pub.teamScoresBefore || (this.room && this.room.state && this.room.state.teamScores) || { A: 0, B: 0 };
        const scoreBefore = Math.max(0, Math.round(Number(scoresBefore[targetTeam]) || 0));
        const maxWager = sync.computeFinalWagerMax(scoreBefore);
        const wRec = wByTeam[targetTeam];
        const aRec = aByTeam[targetTeam];
        const wagerVal = wRec ? Math.max(0, Math.min(maxWager, Math.round(Number(wRec.amount) || 0))) : 0;
        const answerVal = aRec && typeof aRec.text === "string" ? aRec.text.trim() : "";

        const nextRevealed = {
          ...(pub.revealedResults || {}),
          [targetTeam]: {
            team: targetTeam,
            wager: wagerVal,
            answer: answerVal,
            judged: null,
            scoreBefore,
            scoreAfter: scoreBefore,
            submittedByName: (aRec && aRec.playerName) || (wRec && wRec.playerName) || ""
          }
        };
        const now = sync.getServerNow();
        await sync.updateFinalWagerPublic({
          stage: "reveal",
          revealStep: curStep + 1,
          revealedResults: nextRevealed,
          sfx: { type: "vote-reveal", ts: now }
        });
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handleFinalWagerJudge(teamKey, verdict) {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      const cleanTeam = teamKey === "B" ? "B" : "A";
      const cleanVerdict = verdict === "correct" ? "correct" : "wrong";
      const revealed = { ...(pub.revealedResults || {}) };
      const curRec = revealed[cleanTeam];
      if (!curRec) return;

      this._fwBusy = true;
      this._render(true);
      try {
        const scoresBefore = pub.teamScoresBefore || (this.room && this.room.state && this.room.state.teamScores) || { A: 0, B: 0 };
        const scoreBefore = Math.max(0, Math.round(Number(curRec.scoreBefore ?? scoresBefore[cleanTeam]) || 0));
        const wagerVal = Math.max(0, Math.round(Number(curRec.wager) || 0));
        const scoreAfter = sync.computeFinalWagerScoreAfter(scoreBefore, wagerVal, cleanVerdict);

        revealed[cleanTeam] = {
          ...curRec,
          judged: cleanVerdict,
          scoreBefore,
          scoreAfter
        };

        const revealStep = Math.max(0, Math.min(2, Number(pub.revealStep) || 0));
        const bothJudged = Boolean(
          revealStep >= 2 &&
            revealed.A &&
            (revealed.A.judged === "correct" || revealed.A.judged === "wrong") &&
            revealed.B &&
            (revealed.B.judged === "correct" || revealed.B.judged === "wrong")
        );

        const nextScores = {
          A: revealed.A && revealed.A.judged ? Number(revealed.A.scoreAfter) : Math.max(0, Math.round(Number(scoresBefore.A) || 0)),
          B: revealed.B && revealed.B.judged ? Number(revealed.B.scoreAfter) : Math.max(0, Math.round(Number(scoresBefore.B) || 0))
        };
        const now = sync.getServerNow();

        await sync.updateFinalWagerPublic(
          {
            stage: bothJudged ? "done" : "reveal",
            revealedResults: revealed,
            sfx: { type: bothJudged ? "win" : cleanVerdict === "correct" ? "correct" : "wrong", ts: now }
          },
          { syncStateScores: nextScores }
        );
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handlePlayerLockFinalWager() {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      const inp = document.getElementById("tvj-fw-wager-input");
      const rawVal = inp ? inp.value : this._fwWagerInput;
      const numVal = Number(rawVal);
      const myTeam = this.playerTeam === "B" ? "B" : "A";
      const scoresBefore = pub.teamScoresBefore || (this.room && this.room.state && this.room.state.teamScores) || { A: 0, B: 0 };
      const maxWager = sync.computeFinalWagerMax(scoresBefore[myTeam]);
      const clamped = Math.max(0, Math.min(maxWager, Math.round(Number.isFinite(numVal) ? numVal : 0)));

      this._fwBusy = true;
      this._render(true);
      try {
        const res = await sync.submitFinalWager({
          roundId: pub.roundId,
          team: myTeam,
          amount: clamped
        });
        if (res && res.ok) {
          this._fwMyWager = { roundId: pub.roundId, amount: res.wager.amount, team: myTeam };
          this._fwWagerInput = String(res.wager.amount);
          try {
            navigator.vibrate?.(40);
          } catch (_e) {}
        }
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    async _handlePlayerSubmitFinalAnswer() {
      const sync = window.TaaleelahTvRoomSync;
      const pub = this.room && this.room.partyGame && this.room.partyGame.public;
      if (!sync || !pub || pub.gameType !== "final_wager" || this._fwBusy) return;
      const inp = document.getElementById("tvj-fw-answer-input");
      const rawTxt = String((inp ? inp.value : this._fwAnswerInput) || "").trim().slice(0, 160);
      if (!rawTxt) {
        this.errorMsg = "اكتب إجابة فريقك قبل الإرسال.";
        this._render(true);
        return;
      }
      const myTeam = this.playerTeam === "B" ? "B" : "A";
      this._fwBusy = true;
      this.errorMsg = "";
      this._render(true);
      try {
        const res = await sync.submitFinalAnswer({
          roundId: pub.roundId,
          team: myTeam,
          text: rawTxt
        });
        if (res && res.ok) {
          this._fwMyAnswer = { roundId: pub.roundId, text: res.answer.text, team: myTeam };
          this._fwAnswerInput = res.answer.text;
          try {
            navigator.vibrate?.(40);
          } catch (_e) {}
        }
      } finally {
        this._fwBusy = false;
        this._render(true);
      }
    }

    _renderPartyGameLauncherExtraHtml(activePlayersCount) {
      const party = window.TaaleelahTvPartyGames;
      if (this.selectedGameId === "audience_challenge") {
        const packs = party && typeof party.getFeudPacks === "function" ? party.getFeudPacks() : [{ id: "all", label: "شامل / عشوائي", icon: "", count: 25 }];
        return `
          <div class="tvj-party-config-box">
            <div class="tvj-field">
              <label for="tvj-feud-pack-select" class="tvj-inline-label">${tvjIcon("layers")}<span>حزمة أسئلة «تحدي الجمهور»</span></label>
              <select id="tvj-feud-pack-select" class="tvj-input tvj-select">
                ${packs
                  .map(
                    (p) =>
                      `<option value="${escapeHtml(p.id)}"${this.feudPackId === p.id ? " selected" : ""}>${escapeHtml(p.label)} (${Number(p.count) || 0} سؤال)</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="tvj-field">
              <span class="tvj-field-label tvj-inline-label">${tvjIcon("hash")}<span>عدد الجولات (×1 ثم ×2 ثم ×3)</span></span>
              <div class="tvj-dur-pills">
                ${[3, 4, 5]
                  .map(
                    (n) =>
                      `<button type="button" class="tvj-dur-btn${this.feudTotalRounds === n ? " is-active" : ""}" data-feud-rounds="${n}">${n} جولات${n === 4 ? " (قياسي)" : ""}</button>`
                  )
                  .join("")}
              </div>
            </div>
            <button type="button" id="tvj-toggle-feud-fm" class="tvj-btn ${this.feudEnableFastMoney ? "tvj-btn-success" : "tvj-btn-secondary"}">
              ${tvjIcon("zap")}<span>${this.feudEnableFastMoney ? "الجولة السريعة (Fast Money): مفعّلة" : "الجولة السريعة: معطّلة"}</span>
            </button>
            <div class="tvj-two-col-inputs">
              <div class="tvj-field">
                <label for="tvj-team-a-name" class="tvj-inline-label">${tvjTeamDot("A")}<span>اسم الفريق الأول</span></label>
                <input type="text" id="tvj-team-a-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamANameInput)}" />
              </div>
              <div class="tvj-field">
                <label for="tvj-team-b-name" class="tvj-inline-label">${tvjTeamDot("B")}<span>اسم الفريق الثاني</span></label>
                <input type="text" id="tvj-team-b-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamBNameInput)}" />
              </div>
            </div>
            <div class="tvj-alert is-info">${tvjIcon("lock")}<span>الإجابات السرية والمرادفات تظهر على جوالك كمقدّم فقط دون أي تسريب</span></div>
          </div>
        `;
      }

      if (this.selectedGameId === "charades") {
        const charadesCats = party ? party.getCharadesCategories() : [];
        const players = this._getPlayersList().filter((p) => p.online !== false && p.role !== "audience");
        return `
          <div class="tvj-party-config-box">
            ${this._renderSubcategoryPickerHtml({
              items: charadesCats,
              selectedIds: this.charadesSubcategoryIds,
              searchQuery: this.subcatSearchQuery,
              scope: "charades",
              label: "فئات «من غير كلام» الفرعية"
            })}
            <div class="tvj-field">
              <label for="tvj-charades-actor-select" class="tvj-inline-label">${tvjIcon("clapperboard")}<span>الممثّل الأول (تُرسل الكلمة لجواله فقط)</span></label>
              <select id="tvj-charades-actor-select" class="tvj-input tvj-select">
                <option value=""${!this.charadesActorId ? " selected" : ""}>اختيار تلقائي من اللاعبين</option>
                ${players
                  .map(
                    (p) =>
                      `<option value="${escapeHtml(p.id)}"${this.charadesActorId === p.id ? " selected" : ""}>${escapeHtml(p.name)}${p.id === this.playerId ? " (أنت)" : ""}</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="tvj-field">
              <span class="tvj-field-label tvj-inline-label">${tvjIcon("timer")}<span>مدة دور التمثيل</span></span>
              <div class="tvj-dur-pills">
                ${[60, 90, 120]
                  .map(
                    (sec) =>
                      `<button type="button" class="tvj-dur-btn${this.charadesDurationSec === sec ? " is-active" : ""}" data-charades-dur="${sec}">${sec} ث</button>`
                  )
                  .join("")}
              </div>
            </div>
            <div class="tvj-alert is-info">${tvjIcon("lock")}<span>الكلمة السرية محجوبة تماماً عن التلفزيون وتظهر للممثّل بدرع «اضغط مطولاً للكشف»</span></div>
          </div>
        `;
      }

      if (this.selectedGameId === "out_of_loop") {
        const oolCats = party ? party.getOutOfLoopCategories() : [];
        return `
          <div class="tvj-party-config-box">
            ${this._renderSubcategoryPickerHtml({
              items: oolCats,
              selectedIds: this.oolSelectedSubcategoryIds,
              searchQuery: this.subcatSearchQuery,
              scope: "ool",
              label: "فئات «مين برا السالفة» (اختر فئة أو أكثر)"
            })}
            <div class="tvj-field">
              <span class="tvj-field-label tvj-inline-label">${tvjIcon("detective")}<span>عدد الخارجين عن السالفة</span></span>
              <div class="tvj-team-picker">
                <button type="button" class="tvj-dur-btn${this.oolOutCount === 1 ? " is-active" : ""}" data-ool-count="1">1 لاعب</button>
                <button type="button" class="tvj-dur-btn${this.oolOutCount === 2 ? " is-active" : ""}" data-ool-count="2" ${activePlayersCount < 6 ? "disabled" : ""}>2 لاعبين (لـ 6+)</button>
              </div>
            </div>
            <div class="tvj-field">
              <span class="tvj-field-label tvj-inline-label">${tvjIcon("timer")}<span>مدة جولة النقاش</span></span>
              <div class="tvj-dur-pills">
                ${[60, 90, 120, 180]
                  .map(
                    (sec) =>
                      `<button type="button" class="tvj-dur-btn${this.oolDiscussionSec === sec ? " is-active" : ""}" data-ool-dur="${sec}">${sec} ث</button>`
                  )
                  .join("")}
              </div>
            </div>
            ${
              activePlayersCount < 3
                ? `<div class="tvj-alert is-warn">${tvjIcon("alert-triangle")}<span>تحتاج «مين برا السالفة» إلى 3 لاعبين متصلين على الأقل (الحالي: ${activePlayersCount})</span></div>`
                : `<div class="tvj-alert is-info">${tvjIcon("check-circle")}<span>جاهز للتوزيع السري على ${activePlayersCount} لاعبين بدون أي تسريب على التلفزيون</span></div>`
            }
          </div>
        `;
      }

      if (this.selectedGameId === "mafia") {
        const maxMafia = Math.max(1, Math.floor((Math.max(4, activePlayersCount) - 1) / 2));
        const rec = party ? party.getRecommendedMafiaCounts(activePlayersCount) : { mafiaCount: 1 };
        const silencerOn = this.mafiaSilencerEnabled === null ? activePlayersCount >= 5 : Boolean(this.mafiaSilencerEnabled);
        let effectiveMafia = Math.max(1, Math.min(maxMafia, this.mafiaCount || rec.mafiaCount));
        let displayRegMafia = effectiveMafia;
        if (silencerOn) {
          displayRegMafia = maxMafia === 1 ? 0 : Math.max(1, Math.min(maxMafia - 1, effectiveMafia));
        }
        const totalMafiaSide = displayRegMafia + (silencerOn ? 1 : 0);
        const citizensEst = Math.max(
          0,
          activePlayersCount - totalMafiaSide - (this.mafiaDoctorEnabled ? 1 : 0) - (this.mafiaDetectiveEnabled ? 1 : 0)
        );
        return `
          <div class="tvj-party-config-box">
            <div class="tvj-field">
              <span class="tvj-field-label tvj-inline-label">${tvjIcon("mask")}<span>عدد المافيا (توزيع تلقائي ذكي)</span></span>
              <div class="tvj-dur-pills">
                ${[1, 2, 3]
                  .map(
                    (n) =>
                      `<button type="button" class="tvj-dur-btn${effectiveMafia === n ? " is-active" : ""}" data-mafia-count="${n}" ${n > maxMafia ? "disabled" : ""}>${n} مافيا</button>`
                  )
                  .join("")}
              </div>
            </div>
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-toggle-mafia-silencer" class="tvj-btn ${silencerOn ? "tvj-btn-danger-ghost" : "tvj-btn-secondary"}">
                ${tvjIcon("mic-off")}<span>${silencerOn ? "المُسكّت: مفعّل" : "المُسكّت: معطّل"}</span>
              </button>
              <button type="button" id="tvj-toggle-mafia-doc" class="tvj-btn ${this.mafiaDoctorEnabled ? "tvj-btn-success" : "tvj-btn-secondary"}">
                ${tvjIcon("stethoscope")}<span>${this.mafiaDoctorEnabled ? "الطبيب: مفعّل" : "الطبيب: معطّل"}</span>
              </button>
              <button type="button" id="tvj-toggle-mafia-det" class="tvj-btn ${this.mafiaDetectiveEnabled ? "tvj-btn-primary" : "tvj-btn-secondary"}">
                ${tvjIcon("search")}<span>${this.mafiaDetectiveEnabled ? "المحقق: مفعّل" : "المحقق: معطّل"}</span>
              </button>
            </div>
            ${
              activePlayersCount < 4
                ? `<div class="tvj-alert is-warn">${tvjIcon("alert-triangle")}<span>تحتاج «المافيا» إلى 4 لاعبين متصلين على الأقل (الحالي: ${activePlayersCount})</span></div>`
                : `<div class="tvj-alert is-info">${tvjIcon("check-circle")}<span>التوزيع: ${displayRegMafia > 0 ? `${displayRegMafia} مافيا • ` : ""}${silencerOn ? "1 مُسكّت • " : ""}${this.mafiaDoctorEnabled ? "1 طبيب • " : ""}${this.mafiaDetectiveEnabled ? "1 محقق • " : ""}${citizensEst} مواطن (الجولة الأولى بدون إقصاء)</span></div>`
            }
          </div>
        `;
      }

      return "";
    }

    _matchFeudHostInput(allAnswers, rawInput) {
      if (!Array.isArray(allAnswers) || allAnswers.length === 0) return -1;
      const typed = String(rawInput || "").trim();
      if (!typed) return -1;
      const bank = window.SeenJeemFamilyFeudBank;
      if (bank && typeof bank.matchAnswer === "function") {
        return bank.matchAnswer(allAnswers, typed);
      }
      const norm = (s) =>
        String(s || "")
          .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
          .replace(/[أإآٱ]/g, "ا")
          .replace(/ة/g, "ه")
          .replace(/ى/g, "ي")
          .toLowerCase()
          .trim()
          .replace(/\s+/g, " ");
      const qn = norm(typed);
      if (!qn) return -1;
      return allAnswers.findIndex((a) => {
        const pool = [a.text, ...(Array.isArray(a.aliases) ? a.aliases : [])];
        return pool.some((c) => {
          const cn = norm(c);
          return cn && (cn === qn || (qn.length >= 3 && (cn.includes(qn) || qn.includes(cn))));
        });
      });
    }

    _computeFeudHostStructuralKey(pub, priv, buzzer) {
      if (!pub || pub.gameType !== "audience_challenge") return "";
      const p = priv || {};
      const allAns = Array.isArray(p.allAnswers) ? p.allAnswers : [];
      const fm = (p && p.fastMoneyPrivate) || pub.fastMoneyPublic || null;
      const fo = pub.faceOff || {};
      const bw = pub.buzzWinner || null;
      let fmSig = "";
      if (fm) {
        const p1Sig = (Array.isArray(fm.p1Answers) ? fm.p1Answers : [])
          .map((a) => `${(a && a.text) || ""}:${a && a.points != null ? a.points : ""}`)
          .join(",");
        const p2Sig = (Array.isArray(fm.p2Answers) ? fm.p2Answers : [])
          .map((a) => `${(a && a.text) || ""}:${a && a.points != null ? a.points : ""}`)
          .join(",");
        fmSig = [fm.subPhase || "", fm.activeQIdx ?? "", fm.timerRunning ? 1 : 0, fm.revealStep ?? "", p1Sig, p2Sig].join("|");
      }
      return JSON.stringify([
        this.hostSubTab,
        this.statusBanner || "",
        this.errorMsg || "",
        this.reactionToast || "",
        Date.now() < this.reactionCooldownUntil ? 1 : 0,
        Boolean(this.room && this.room.meta && this.room.meta.tvMuted),
        pub.phase || "",
        pub.roundKey || "",
        pub.roundNumber || 0,
        pub.multiplier || 1,
        pub.roundPot || 0,
        pub.strikes || 0,
        pub.activeTeamIdx ?? "",
        pub.stealTeamIdx ?? "",
        pub.awardedToTeam ?? "",
        (pub.scores || []).join(","),
        bw ? `${bw.playerId || ""}:${bw.name || ""}` : "",
        buzzer && buzzer.winnerId ? `${buzzer.winnerId}:${buzzer.locked ? 1 : 0}` : "",
        `${fo.firstTeamIdx ?? ""},${fo.firstPoints ?? ""},${fo.secondTeamIdx ?? ""},${fo.secondPoints ?? ""},${fo.winnerTeamIdx ?? ""},${fo.awaitingCounter ? 1 : 0}`,
        allAns.map((a) => (a.revealed ? "1" : "0")).join(""),
        (pub.answers || []).map((a) => (a.revealed ? "1" : "0")).join(""),
        this._feudMatcherFeedback ? `${this._feudMatcherFeedback.kind}:${this._feudMatcherFeedback.text}` : "",
        this._feudLastMatchedIdx,
        fmSig
      ]);
    }

    _renderFeudHostRemoteHtml(pub, priv, isMuted) {
      const teamNames = Array.isArray(pub.teamNames) && pub.teamNames.length >= 2 ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) && pub.scores.length >= 2 ? pub.scores : [0, 0];
      const phase = pub.phase || "faceoff";
      const mult = Number(pub.multiplier) || 1;
      const allAnswers = priv && Array.isArray(priv.allAnswers) ? priv.allAnswers : [];
      const curRk = String(pub.roundKey || "");
      if (curRk && curRk !== this._feudLastRoundKey) {
        this._feudLastRoundKey = curRk;
        this._feudMatcherQuery = "";
        this._feudMatcherFeedback = null;
        this._feudLastMatchedIdx = -1;
      }

      const isAwarded = pub.awardedToTeam !== null && pub.awardedToTeam !== undefined;
      const unrevealedCount = allAnswers.filter((a) => !a.revealed).length;

      const smartMatcherHtml =
        !isAwarded && (phase === "faceoff" || phase === "board" || phase === "steal") && allAnswers.length > 0
          ? `
            <div class="tvj-feud-matcher" role="region" aria-label="المطابقة الذكية لإجابات الجمهور">
              <div class="tvj-feud-matcher-row">
                <input
                  type="text"
                  id="tvj-feud-smart-input"
                  class="tvj-input tvj-feud-matcher-input"
                  placeholder="اكتب إجابة اللاعب للمطابقة الفورية..."
                  value="${escapeHtml(this._feudMatcherQuery || "")}"
                  autocomplete="off"
                  maxlength="60"
                />
                <button type="button" id="tvj-feud-smart-btn" class="tvj-btn tvj-btn-primary tvj-btn-compact">طابق</button>
              </div>
              ${
                this._feudMatcherFeedback && this._feudMatcherFeedback.text
                  ? `<div class="tvj-feud-matcher-fb is-${escapeHtml(this._feudMatcherFeedback.kind || "info")}" aria-live="polite">${escapeHtml(this._feudMatcherFeedback.text)}</div>`
                  : ""
              }
            </div>
          `
          : "";

      const secretAnswersListHtml =
        allAnswers.length > 0
          ? `
            <div class="tvj-feud-secret-list" aria-label="الإجابات السرية للمُقدّم">
              ${allAnswers
                .map((a) => {
                  const aliasesTxt =
                    Array.isArray(a.aliases) && a.aliases.length > 0
                      ? `<span class="tvj-feud-ans-aliases">مرادفات: ${escapeHtml(a.aliases.join("، "))}</span>`
                      : "";
                  return `
                    <button
                      type="button"
                      class="tvj-feud-secret-btn${a.revealed ? " is-revealed" : ""}${this._feudLastMatchedIdx === a.idx ? " is-match-flash" : ""}"
                      data-feud-reveal="${a.idx}"
                      ${a.revealed ? "disabled" : ""}
                    >
                      <span class="tvj-feud-rank">${a.rank}</span>
                      <span class="tvj-feud-ans-body">
                        <strong class="tvj-feud-ans-main">${escapeHtml(a.text)}</strong>
                        ${aliasesTxt}
                      </span>
                      <span class="tvj-feud-pts">${(Number(a.points) || 0) * mult}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          `
          : `<div class="tvj-alert is-info">${tvjIcon("lock")}<span>جاري مزامنة قائمة الإجابات السرية للمقدم...</span></div>`;

      let stageHtml = "";

      if (phase === "faceoff" || phase === "play_or_pass") {
        const bw = pub.buzzWinner || null;
        const fo = pub.faceOff || {};
        const activeFaceTeam = fo.awaitingCounter
          ? fo.secondTeamIdx !== null
            ? fo.secondTeamIdx
            : 1
          : bw
            ? Number(bw.teamIdx) === 1
              ? 1
              : 0
            : 0;
        stageHtml = `
          <section class="tvj-card tvj-feud-host-card">
            <div class="tvj-section-head-inline">
              <span class="tvj-pill is-gold">${tvjIcon("zap")}<span>${phase === "play_or_pass" ? "قرار اللعب أو التمرير" : "المواجهة (Face-Off)"} • جولة ${pub.roundNumber || 1} (×${mult})</span></span>
              <span class="tvj-pill">النقاط: ${Number(pub.roundPot) || 0}</span>
            </div>
            <h3 class="tvj-feud-q-title">${escapeHtml((priv && priv.question) || pub.question || "")}</h3>
            ${
              phase === "play_or_pass"
                ? `
                  <div class="tvj-alert is-success">${tvjIcon("trophy")}<span>فاز بالمواجهة: <strong>${escapeHtml(teamNames[fo.winnerTeamIdx ?? 0])}</strong></span></div>
                  <div class="tvj-ctrl-grid-2">
                    <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-feud-cmd="PLAY_OR_PASS" data-feud-action="play">${tvjIcon("play")}<span>العب الجولة (Play)</span></button>
                    <button type="button" class="tvj-btn tvj-btn-amber tvj-btn-lg" data-feud-cmd="PLAY_OR_PASS" data-feud-action="pass">${tvjIcon("repeat")}<span>مرّر للخصم (Pass)</span></button>
                  </div>
                `
                : `
                  <div class="tvj-feud-buzz-bar${bw ? " has-winner" : ""}">
                    ${
                      bw && bw.name
                        ? `${tvjIcon("bell")}<span>أسرع جرس: <strong>${escapeHtml(bw.name)}</strong> (${escapeHtml(bw.teamName || teamNames[bw.teamIdx ?? 0])})${bw.reactionMs != null ? ` • ${bw.reactionMs}ms` : ""}</span>`
                        : `${tvjIcon("bell")}<span>الجرس مفتوح على هواتف اللاعبين الآن...</span>`
                    }
                  </div>
                  ${
                    fo.awaitingCounter
                      ? `<div class="tvj-alert is-warn">${tvjIcon("repeat")}<span>الدور الآن على <strong>${escapeHtml(teamNames[fo.secondTeamIdx ?? 1])}</strong> لإعطاء إجابة أعلى</span></div>`
                      : ""
                  }
                  <div class="tvj-ctrl-grid-2">
                    ${
                      bw
                        ? `<button type="button" class="tvj-btn tvj-btn-danger" data-feud-cmd="FACEOFF_MISS" data-feud-team="${activeFaceTeam}">${tvjIcon("x-circle")}<span>إجابة «${escapeHtml(teamNames[activeFaceTeam])}» خاطئة</span></button>
                           <button type="button" class="tvj-btn tvj-btn-amber" data-feud-cmd="REOPEN_BUZZ">${tvjIcon("rotate-ccw")}<span>إعادة فتح الجرس</span></button>`
                        : `<button type="button" class="tvj-btn tvj-btn-primary" data-feud-cmd="SIM_BUZZ" data-feud-team="0">${tvjIcon("bell")}<span>جرس ${escapeHtml(teamNames[0])}</span></button>
                           <button type="button" class="tvj-btn tvj-btn-amber" data-feud-cmd="SIM_BUZZ" data-feud-team="1">${tvjIcon("bell")}<span>جرس ${escapeHtml(teamNames[1])}</span></button>`
                    }
                  </div>
                  <div class="tvj-ctrl-grid-2">
                    <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="BEGIN_BOARD_TEAM" data-feud-team="0">${tvjTeamDot("A")}<span>بدء مباشر: ${escapeHtml(teamNames[0])}</span></button>
                    <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="BEGIN_BOARD_TEAM" data-feud-team="1">${tvjTeamDot("B")}<span>بدء مباشر: ${escapeHtml(teamNames[1])}</span></button>
                  </div>
                `
            }
            ${smartMatcherHtml}
            ${secretAnswersListHtml}
          </section>
        `;
      } else if (phase === "board" || phase === "steal" || phase === "round_end") {
        const isSteal = phase === "steal";
        const isRoundEnd = phase === "round_end";
        const isLastRound = (Number(pub.roundIndex) || 0) + 1 >= (Number(pub.totalRounds) || 4);
        const nextLbl = isLastRound
          ? priv && priv.enableFastMoney !== false
            ? `${tvjIcon("zap")}<span>الجولة السريعة (Fast Money)</span>`
            : `${tvjIcon("trophy")}<span>إعلان النتيجة النهائية</span>`
          : `${tvjIcon("arrow-left")}<span>الجولة التالية</span>`;

        let contextualHtml = "";
        if (isRoundEnd) {
          contextualHtml = `
            <div class="tvj-ctrl-grid-2">
              ${
                unrevealedCount > 0
                  ? `<button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-lg" data-feud-cmd="REVEAL_ALL">${tvjIcon("eye")}<span>كشف الإجابات المتبقية (${unrevealedCount})</span></button>`
                  : ""
              }
              <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg${unrevealedCount === 0 ? " tvj-span-2" : ""}" data-feud-cmd="NEXT_ROUND">${nextLbl}</button>
            </div>
          `;
        } else if (isSteal) {
          contextualHtml = `
            <button type="button" class="tvj-btn tvj-btn-danger tvj-btn-lg" data-feud-cmd="TRIGGER_STRIKE" ${isAwarded ? "disabled" : ""}>
              ${tvjIcon("x-circle")}<span>فشلت السرقة (منح النقاط للفريق الأصلي)</span>
            </button>
            <details class="tvj-more-controls">
              <summary class="tvj-inline-label">${tvjIcon("settings")}<span>خيارات إضافية للمقدم</span></summary>
              <div class="tvj-more-controls-body">
                <div class="tvj-ctrl-grid-2">
                  <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-compact" data-feud-cmd="AWARD_POT" data-feud-team="0" ${isAwarded ? "disabled" : ""}>${tvjIcon("trophy")}<span>منح لـ ${escapeHtml(teamNames[0])}</span></button>
                  <button type="button" class="tvj-btn tvj-btn-amber tvj-btn-compact" data-feud-cmd="AWARD_POT" data-feud-team="1" ${isAwarded ? "disabled" : ""}>${tvjIcon("trophy")}<span>منح لـ ${escapeHtml(teamNames[1])}</span></button>
                  <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="REVEAL_ALL">${tvjIcon("eye")}<span>كشف الباقي</span></button>
                  <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="NEXT_ROUND">${tvjIcon("arrow-left")}<span>تخطي للجولة التالية</span></button>
                </div>
              </div>
            </details>
          `;
        } else {
          contextualHtml = `
            <button type="button" class="tvj-btn tvj-btn-danger tvj-btn-lg" data-feud-cmd="TRIGGER_STRIKE" ${isAwarded ? "disabled" : ""}>
              ${tvjIcon("x-circle")}<span>خطأ (X) (${Number(pub.strikes) || 0}/3)</span>
            </button>
            <details class="tvj-more-controls">
              <summary class="tvj-inline-label">${tvjIcon("settings")}<span>خيارات إضافية للمقدم</span></summary>
              <div class="tvj-more-controls-body">
                <div class="tvj-ctrl-grid-2">
                  <button type="button" class="tvj-btn tvj-btn-amber tvj-btn-compact" data-feud-cmd="ACTIVATE_STEAL">${tvjIcon("zap")}<span>تفعيل السرقة يدوياً</span></button>
                  <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="REVEAL_ALL">${tvjIcon("eye")}<span>كشف الباقي (${unrevealedCount})</span></button>
                  <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-compact" data-feud-cmd="AWARD_POT" data-feud-team="0" ${isAwarded ? "disabled" : ""}>${tvjIcon("trophy")}<span>منح لـ ${escapeHtml(teamNames[0])}</span></button>
                  <button type="button" class="tvj-btn tvj-btn-amber tvj-btn-compact" data-feud-cmd="AWARD_POT" data-feud-team="1" ${isAwarded ? "disabled" : ""}>${tvjIcon("trophy")}<span>منح لـ ${escapeHtml(teamNames[1])}</span></button>
                </div>
                <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="NEXT_ROUND">${tvjIcon("arrow-left")}<span>تخطي للجولة التالية</span></button>
              </div>
            </details>
          `;
        }

        stageHtml = `
          <section class="tvj-card tvj-feud-host-card">
            <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">
              <button type="button" class="qrep-trigger-btn is-compact" data-tvj-report-q="feud" title="تبليغ عن خطأ بالسؤال">${tvjIcon("flag")}<span>تبليغ عن خطأ</span></button>
            </div>
            <h3 class="tvj-feud-q-title">${escapeHtml((priv && priv.question) || pub.question || "")}</h3>
            ${isSteal ? `<div class="tvj-alert is-error">${tvjIcon("zap")}<span>حالة السرقة الآن لصالح: <strong>${escapeHtml(teamNames[pub.stealTeamIdx ?? 0])}</strong></span></div>` : ""}
            ${isAwarded ? `<div class="tvj-alert is-success">${tvjIcon("trophy")}<span>تم منح ${Number(pub.roundPot) || 0} نقطة إلى «${escapeHtml(teamNames[pub.awardedToTeam ?? 0])}»</span></div>` : ""}
            ${smartMatcherHtml}
            ${secretAnswersListHtml}
            ${contextualHtml}
          </section>
        `;
      } else if (phase === "fast_money" && priv && priv.fastMoneyPrivate) {
        const fm = priv.fastMoneyPrivate;
        const activeQ = (fm.questions && fm.questions[fm.activeQIdx]) || (fm.questions && fm.questions[0]) || { question: "", answers: [] };
        const pIdx = fm.subPhase === "p2" ? 1 : 0;
        const fmSecs = Number(fm.durationSeconds) || (fm.subPhase === "p2" ? 25 : 20);
        const curAns = ((pIdx === 0 ? fm.p1Answers : fm.p2Answers) || [])[fm.activeQIdx] || { text: "", points: 0 };

        stageHtml = `
          <section class="tvj-card tvj-feud-host-card">
            <div class="tvj-section-head-inline">
              <span class="tvj-pill is-gold">${tvjIcon("zap")}<span>الجولة السريعة — ${fm.subPhase === "p1" ? "اللاعب الأول" : fm.subPhase === "p2" ? "اللاعب الثاني" : "الكشف النهائي"}</span></span>
              <span class="tvj-pill">${tvjIcon("timer")} <strong id="tv-fm-timer-val" class="tvj-fm-timer-val${Number(fm.timeLeft) > 0 && Number(fm.timeLeft) <= 5 ? " is-urgent" : ""}">${Number(fm.timeLeft) || 0}</strong>ث</span>
            </div>
            ${
              fm.subPhase !== "reveal"
                ? `
                  <div class="tvj-feud-fm-qtabs">
                    ${(fm.questions || [])
                      .map((_q, i) => {
                        const ansArr = pIdx === 0 ? fm.p1Answers : fm.p2Answers;
                        const done = Boolean(ansArr && ansArr[i] && ansArr[i].text);
                        return `<button type="button" class="tvj-dur-btn${fm.activeQIdx === i ? " is-active" : ""}${done ? " is-done" : ""}" data-feud-fm-q="${i}">س${i + 1}${done ? " ✓" : ""}</button>`;
                      })
                      .join("")}
                  </div>
                  <h3 class="tvj-feud-q-title">${escapeHtml(activeQ.question || "")}</h3>
                  ${
                    fm.subPhase === "p2" && fm.p1Answers && fm.p1Answers[fm.activeQIdx] && fm.p1Answers[fm.activeQIdx].text
                      ? `<div class="tvj-alert is-warn">${tvjIcon("eye")}<span>إجابة اللاعب الأول (سري لك): <strong>${escapeHtml(fm.p1Answers[fm.activeQIdx].text)}</strong> (${fm.p1Answers[fm.activeQIdx].points})</span></div>`
                      : ""
                  }
                  <div class="tvj-feud-fm-chips">
                    ${(activeQ.answers || [])
                      .map(
                        (a) =>
                          `<button type="button" class="tvj-feud-fm-chip" data-feud-fm-pick-text="${escapeHtml(a.text)}" data-feud-fm-pick-pts="${Number(a.points) || 0}">${escapeHtml(a.text)} <strong>(${Number(a.points) || 0})</strong></button>`
                      )
                      .join("")}
                  </div>
                  <div class="tvj-feud-fm-inputs">
                    <input type="text" id="tvj-feud-fm-text" class="tvj-input" placeholder="اكتب إجابة اللاعب أو اختر شريحة..." value="${escapeHtml(curAns.text || "")}" maxlength="60" autocomplete="off" />
                    <input type="number" id="tvj-feud-fm-pts" class="tvj-input tvj-feud-fm-pts-inp" min="0" max="100" value="${Number(curAns.points) || 0}" />
                    <button type="button" id="tvj-feud-fm-save" class="tvj-btn tvj-btn-primary tvj-btn-compact">${tvjIcon("check")}<span>حفظ</span></button>
                  </div>
                  <div class="tvj-ctrl-grid-3">
                    <button type="button" class="tvj-btn ${fm.timerRunning ? "tvj-btn-amber" : "tvj-btn-primary"} tvj-btn-compact" data-feud-cmd="${fm.timerRunning ? "FM_PAUSE_TIMER" : "FM_START_TIMER"}">
                      ${fm.timerRunning ? `${tvjIcon("pause")}<span>إيقاف ${fmSecs}ث</span>` : `${tvjIcon("play")}<span>بدء ${fmSecs}ث</span>`}
                    </button>
                    <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="FM_RESET_TIMER">${tvjIcon("rotate-ccw")}<span>${fmSecs}ث</span></button>
                    <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-compact" data-feud-cmd="FM_PASS_QUESTION">${tvjIcon("skip-forward")}<span>تخطي</span></button>
                  </div>
                  <div class="tvj-ctrl-grid-2">
                    ${
                      fm.subPhase === "p2"
                        ? `<button type="button" class="tvj-btn tvj-btn-danger" data-feud-cmd="FM_DUPLICATE">${tvjIcon("repeat")}<span>مكررة (Duplicate)</span></button>
                           <button type="button" class="tvj-btn tvj-btn-success" data-feud-cmd="FM_START_REVEAL">${tvjIcon("sparkles")}<span>بدء الكشف</span></button>`
                        : `<button type="button" class="tvj-btn tvj-btn-gold tvj-span-2" data-feud-cmd="FM_SWITCH_P2">${tvjIcon("eye-off")}<span>إخفاء والانتقال للاعب الثاني (25ث)</span></button>`
                    }
                  </div>
                `
                : `
                  <div class="tvj-ctrl-grid-2">
                    <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-feud-cmd="FM_REVEAL_NEXT" ${(Number(fm.revealStep) || 0) >= 10 ? "disabled" : ""}>${tvjIcon("sparkles")}<span>كشف التالي (${Number(fm.revealStep) || 0}/10)</span></button>
                    <button type="button" class="tvj-btn tvj-btn-secondary" data-feud-cmd="FM_REVEAL_ALL">${tvjIcon("eye")}<span>كشف الكل</span></button>
                  </div>
                  <button type="button" class="tvj-btn tvj-btn-success tvj-btn-lg" data-feud-cmd="FINISH_GAME">${tvjIcon("trophy")}<span>إنهاء وعرض النتيجة</span></button>
                `
            }
          </section>
        `;
      } else {
        stageHtml = `
          <section class="tvj-card tvj-party-summary-card">
            <div class="tvj-wait-ico" aria-hidden="true">${tvjIcon("trophy", "tvj-wait-svg")}</div>
            <h2>انتهت مباراة تحدي الجمهور!</h2>
            <div class="tvj-ctrl-grid-2">
              <button type="button" class="tvj-btn tvj-btn-primary" data-party-host-act="feud_replay">${tvjIcon("repeat")}<span>مباراة جديدة</span></button>
              <button type="button" class="tvj-btn tvj-btn-success" data-party-host-act="end_to_recap">${tvjIcon("camera")}<span>بطاقة الستوري 9:16</span></button>
            </div>
          </section>
        `;
      }

      return `
        <div id="tvj-feud-host-stage" class="tvj-feud-host-stage">
          <section class="tvj-card tvj-feud-mini-scorebar">
            <div class="tvj-feud-ms-team is-a${pub.activeTeamIdx === 0 ? " is-active" : ""}">
              <span class="tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames[0])}</span></span>
              <strong>${Number(scores[0]) || 0}</strong>
            </div>
            <div class="tvj-feud-ms-pot">
              <span>النقاط (×${mult})</span>
              <strong>${Number(pub.roundPot) || 0}</strong>
            </div>
            <div class="tvj-feud-ms-team is-b${pub.activeTeamIdx === 1 ? " is-active" : ""}">
              <span class="tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames[1])}</span></span>
              <strong>${Number(scores[1]) || 0}</strong>
            </div>
          </section>

          ${stageHtml}

          <section class="tvj-card tvj-controls-card">
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
              </button>
              <button type="button" class="tvj-btn tvj-btn-danger-ghost" data-party-host-act="exit_lobby">
                ${tvjIcon("home")}<span>العودة للوبي</span>
              </button>
            </div>
          </section>
        </div>
      `;
    }

    _renderFeudPublicBoardForMobileHtml(pub, { isAudience = false } = {}) {
      const teamNames = Array.isArray(pub.teamNames) && pub.teamNames.length >= 2 ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) && pub.scores.length >= 2 ? pub.scores : [0, 0];
      const phase = pub.phase || "faceoff";
      const mult = Number(pub.multiplier) || 1;
      const myTeamIdx = this.playerTeam === "B" ? 1 : 0;
      const spotTeam = phase === "steal" ? pub.stealTeamIdx : pub.activeTeamIdx;

      let turnBannerHtml = "";
      if (!isAudience) {
        if (phase === "board" && spotTeam === myTeamIdx) {
          turnBannerHtml = `<div class="tvj-feud-turn-banner is-my-turn" role="status">🔦 الدور على فريقك الآن — تشاوروا وجاوبوا!</div>`;
        } else if (phase === "steal" && pub.stealTeamIdx === myTeamIdx) {
          turnBannerHtml = `<div class="tvj-feud-turn-banner is-steal-turn" role="status">⚡ فرصة السرقة لفريقك الآن!</div>`;
        } else if (phase === "board" || phase === "steal") {
          turnBannerHtml = `<div class="tvj-feud-turn-banner is-opponent-turn" role="status">👀 دور الفريق الخصم — استعدوا للسرقة</div>`;
        } else if (phase === "play_or_pass") {
          const wIdx = pub.faceOff && pub.faceOff.winnerTeamIdx !== null ? Number(pub.faceOff.winnerTeamIdx) : 0;
          turnBannerHtml = `<div class="tvj-feud-turn-banner is-my-turn" role="status">🏆 «${escapeHtml(teamNames[wIdx])}» فاز بالمواجهة ويختار اللعب أو التمرير!</div>`;
        } else if (phase === "round_end" && pub.awardedToTeam !== null && pub.awardedToTeam !== undefined) {
          turnBannerHtml = `<div class="tvj-feud-turn-banner is-my-turn" role="status">🏆 ذهبت ${Number(pub.roundPot) || 0} نقطة إلى «${escapeHtml(teamNames[pub.awardedToTeam])}»!</div>`;
        }
      }

      if (phase === "fast_money" && pub.fastMoneyPublic) {
        const fm = pub.fastMoneyPublic;
        const isReveal = fm.subPhase === "reveal";
        return `
          <section class="tvj-card tvj-feud-public-card">
            <div class="tvj-section-head-inline">
              <span class="tvj-pill is-gold">⚡ الجولة السريعة (Fast Money)</span>
              <span class="tvj-pill">⏱️ ${Number(fm.timeLeft) || 0}ث • 🏆 ${isReveal ? Number(fm.visibleTotal) || 0 : "—"} / ${Number(fm.target) || 200}</span>
            </div>
            ${fm.duplicateFlash ? `<div class="tvj-alert is-error">🔁 إجابة مكررة! غيّر الإجابة فوراً!</div>` : ""}
            <div class="tvj-feud-pub-list">
              ${(fm.questions || [])
                .map((_q, idx) => {
                  const a1 = (fm.p1Answers && fm.p1Answers[idx]) || {};
                  const a2 = (fm.p2Answers && fm.p2Answers[idx]) || {};
                  const a1Txt = a1.revealed
                    ? `${escapeHtml(a1.text || "—")} (${a1.points})`
                    : fm.subPhase === "p2"
                      ? "🙈 مخفية"
                      : a1.filled
                        ? escapeHtml(a1.text || "✓ مسجّلة")
                        : "••••";
                  const a2Txt = a2.revealed
                    ? `${escapeHtml(a2.text || "—")} (${a2.points})`
                    : fm.subPhase === "p2" && a2.filled
                      ? escapeHtml(a2.text || "✓ مسجّلة")
                      : "••••";
                  return `
                    <div class="tvj-feud-pub-row${a1.revealed || a2.revealed ? " is-revealed" : ""}">
                      <span class="tvj-feud-rank">${idx + 1}</span>
                      <span class="tvj-feud-pub-text">${a1Txt} | ${a2Txt}</span>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </section>
        `;
      }

      if (phase === "game_over") {
        const s0 = Number(scores[0]) || 0;
        const s1 = Number(scores[1]) || 0;
        const winIdx = s0 >= s1 ? 0 : 1;
        return `
          <section class="tvj-card tvj-party-summary-card">
            <div class="tvj-wait-ico" aria-hidden="true">${tvjIcon("trophy", "tvj-wait-svg")}</div>
            <h2>${s0 === s1 ? "تعادل مثير!" : `الفائز: ${escapeHtml(teamNames[winIdx])}!`}</h2>
            <p class="tvj-inline-label" style="justify-content:center;">${tvjTeamDot("A")} ${escapeHtml(teamNames[0])}: <strong>${s0}</strong> • ${tvjTeamDot("B")} ${escapeHtml(teamNames[1])}: <strong>${s1}</strong></p>
          </section>
        `;
      }

      const answers = Array.isArray(pub.answers) ? pub.answers : [];
      const strikes = Number(pub.strikes) || 0;
      return `
        <section class="tvj-card tvj-feud-public-card">
          ${turnBannerHtml}
          <div class="tvj-feud-mini-scorebar is-inline">
            <div class="tvj-feud-ms-team is-a${spotTeam === 0 ? " is-active" : ""}"><span class="tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames[0])}</span></span><strong>${Number(scores[0]) || 0}</strong></div>
            <div class="tvj-feud-ms-pot"><span>النقاط (×${mult})</span><strong>${Number(pub.roundPot) || 0}</strong></div>
            <div class="tvj-feud-ms-team is-b${spotTeam === 1 ? " is-active" : ""}"><span class="tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames[1])}</span></span><strong>${Number(scores[1]) || 0}</strong></div>
          </div>
          <h3 class="tvj-feud-q-title">${escapeHtml(pub.question || "")}</h3>
          <div class="tvj-feud-strikes-mini" aria-label="الأخطاء ${strikes} من 3">
            ${[0, 1, 2].map((i) => `<span class="tvj-feud-strike-dot${i < strikes ? " is-hit" : ""}">✕</span>`).join("")}
          </div>
          <div class="tvj-feud-pub-list">
            ${answers
              .map(
                (a) => `
              <div class="tvj-feud-pub-row${a.revealed ? " is-revealed" : ""}">
                <span class="tvj-feud-rank">${a.rank}</span>
                <span class="tvj-feud-pub-text">${a.revealed ? escapeHtml(a.text || "") : "••••••••••"}</span>
                <span class="tvj-feud-pts">${a.revealed ? (Number(a.points) || 0) * mult : "?"}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </section>
      `;
    }

    _renderPartyHostControlsHtml(pub, isMuted) {
      const phase = pub.phase;
      const isOol = pub.gameType === "out_of_loop";
      const isCharades = pub.gameType === "charades";
      const readyCount = Object.keys(pub.readyPlayerIds || {}).length;
      const votedCount = Object.keys(pub.votedPlayerIds || {}).length;
      const actedCount = Object.keys(pub.actedPlayerIds || {}).length;
      const aliveCount = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds.length : 0;

      let primaryButtons = "";
      if (isCharades) {
        if (phase === "acting") {
          primaryButtons = `
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-charades-correct" class="tvj-btn tvj-btn-success tvj-btn-lg" data-party-host-act="charades_correct">
                ${tvjIcon("check-circle")}<span>صح (+100)</span>
              </button>
              <button type="button" id="tvj-btn-charades-skip" class="tvj-btn tvj-btn-amber tvj-btn-lg" data-party-host-act="charades_skip">
                ${tvjIcon("skip-forward")}<span>تخطي</span>
              </button>
            </div>
            <div class="tvj-ctrl-grid-2">
              <button type="button" class="tvj-btn tvj-btn-secondary" data-party-host-act="charades_switch_actor">
                ${tvjIcon("repeat")}<span>تغيير الممثّل</span>
              </button>
              <button type="button" class="tvj-btn tvj-btn-secondary" data-party-host-act="charades_timeout">
                ${tvjIcon("clock")}<span>إنهاء الدور وكشف الكلمة</span>
              </button>
            </div>
          `;
        } else {
          primaryButtons = `
            <div class="tvj-ctrl-grid-2">
              <button type="button" id="tvj-btn-charades-next" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="charades_next">
                ${tvjIcon("play")}<span>الكلمة التالية</span>
              </button>
              <button type="button" class="tvj-btn tvj-btn-secondary tvj-btn-lg" data-party-host-act="charades_switch_actor">
                ${tvjIcon("repeat")}<span>تغيير الممثّل</span>
              </button>
            </div>
            <button type="button" class="tvj-btn tvj-btn-success" data-party-host-act="end_to_recap">
              ${tvjIcon("camera")}<span>إنهاء وبطاقة الستوري 9:16</span>
            </button>
          `;
        }
      } else if (isOol) {
        if (phase === "reveal") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="ool_discussion">
              ${tvjIcon("message-square")}<span>بدء النقاش الآن (جاهز ${readyCount}/${aliveCount})</span>
            </button>
          `;
        } else if (phase === "discussion") {
          primaryButtons = `
            <div class="tvj-ctrl-grid-2">
              <button type="button" class="tvj-btn tvj-btn-secondary" data-party-host-act="ool_next_pair">${tvjIcon("repeat")}<span>الزوج التالي</span></button>
              <button type="button" class="tvj-btn tvj-btn-primary" data-party-host-act="ool_voting">${tvjIcon("vote")}<span>بدء التصويت</span></button>
            </div>
          `;
        } else if (phase === "voting") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="ool_resolve_vote">
              ${tvjIcon("bar-chart-3")}<span>إغلاق التصويت وكشف النتيجة (${votedCount}/${aliveCount})</span>
            </button>
          `;
        } else if (phase === "final_guess") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="ool_resolve_guess">
              ${tvjIcon("check-circle")}<span>إنهاء التخمين وكشف النتيجة</span>
            </button>
          `;
        } else if (phase === "summary") {
          primaryButtons = `
            <div class="tvj-ctrl-grid-2">
              <button type="button" class="tvj-btn tvj-btn-primary" data-party-host-act="ool_replay">${tvjIcon("repeat")}<span>جولة جديدة</span></button>
              <button type="button" class="tvj-btn tvj-btn-success" data-party-host-act="end_to_recap">${tvjIcon("camera")}<span>بطاقة الستوري 9:16</span></button>
            </div>
          `;
        }
      } else {
        if (phase === "role_reveal") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="mafia_night">
              ${tvjIcon("moon")}<span>بدء طور الليل (جاهز ${readyCount}/${aliveCount})</span>
            </button>
          `;
        } else if (phase === "night") {
          const step = pub.nightStep || "night_intro";
          const stage = pub.nightStepStage || "active";
          const stepDisplayMap = {
            night_intro: "مقدمة الليل (الراوي)",
            mafia_turn: "المافيا",
            silencer_turn: "المُسكّت",
            doctor_turn: "الطبيب",
            detective_turn: "المحقق",
            night_awaiting_host: "انتهت أدوار الليل"
          };
          const stepLabel = stepDisplayMap[step] || pub.nightStepLabel || "طور الليل";
          const isAwaitingHost = step === "night_awaiting_host";
          primaryButtons = isAwaitingHost
            ? `
              <div id="tvj-host-night-status" class="tvj-alert is-success">
                ${tvjIcon("sunrise")}<span>انتهت جميع أدوار الليل — جاهز لإشراقة الصباح والنقاش النهاري</span>
              </div>
              <button type="button" id="tvj-btn-mafia-confirm-morning" class="tvj-btn tvj-btn-success tvj-btn-lg" data-party-host-act="mafia_confirm_morning">
                ${tvjIcon("sunrise")}<span>تأكيد انتهاء الليل وبدء النقاش النهاري</span>
              </button>
            `
            : `
              <div id="tvj-host-night-status" class="tvj-alert is-info">
                ${tvjIcon("moon")}<span>الدور الحالي: <strong>${escapeHtml(stepLabel)}</strong>${stage === "closing" ? " (يرجع للنوم...)" : ""}</span>
              </div>
              <button type="button" id="tvj-btn-mafia-skip-step" class="tvj-btn tvj-btn-amber tvj-btn-lg" data-party-host-act="mafia_skip_night_step">
                ${tvjIcon("skip-forward")}<span>الانتقال للدور التالي</span>
              </button>
            `;
        } else if (phase === "day_reveal") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="mafia_discussion">
              ${tvjIcon("message-square")}<span>بدء النقاش النهاري</span>
            </button>
          `;
        } else if (phase === "day_discussion") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="mafia_voting">
              ${tvjIcon("vote")}<span>فتح التصويت النهاري</span>
            </button>
          `;
        } else if (phase === "day_voting") {
          primaryButtons = `
            ${pub.isRevote ? `<div class="tvj-alert is-warn">${tvjIcon("repeat")}<span>تصويت الإعادة (بعد الدفاع) — الجولة #${Number(pub.revoteCount) || 1}</span></div>` : ""}
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="mafia_resolve_vote">
              ${tvjIcon("scale")}<span>إغلاق التصويت والانتقال للدفاع (${votedCount}/${aliveCount})</span>
            </button>
          `;
        } else if (phase === "day_defense") {
          const ds = pub.defenseState || {};
          const accused = Array.isArray(ds.accused) ? ds.accused : [];
          const isTie = accused.length > 1;
          const isPaused = Boolean(ds.timerPaused);
          primaryButtons = `
            <div class="tvj-alert is-info">
              ${tvjIcon("scale")}<span>قفص الاتهام: <strong>${escapeHtml(accused.map((a) => a.name).join(" و ") || "المُتّهم")}</strong></span>
            </div>
            <button type="button" class="tvj-btn tvj-btn-secondary" data-party-host-act="mafia_defense_timer">
              ${isPaused ? `${tvjIcon("play")}<span>استئناف مؤقت الدفاع</span>` : `${tvjIcon("pause")}<span>إيقاف مؤقت الدفاع</span>`}
            </button>
            <button type="button" id="tvj-btn-mafia-revote" class="tvj-btn tvj-btn-amber tvj-btn-lg" data-party-host-act="mafia_revote">
              ${tvjIcon("repeat")}<span>إعادة التصويت</span>
            </button>
            ${
              isTie
                ? accused
                    .map(
                      (a) => `
                  <button type="button" class="tvj-btn tvj-btn-danger tvj-btn-lg" data-party-host-act="mafia_confirm_elim" data-elim-target="${escapeHtml(a.id)}">
                    ${tvjIcon("gavel")}<span>تأكيد إقصاء ${escapeHtml(a.name)}</span>
                  </button>
                `
                    )
                    .join("")
                : `
                  <button type="button" id="tvj-btn-mafia-confirm-elim" class="tvj-btn tvj-btn-danger tvj-btn-lg" data-party-host-act="mafia_confirm_elim">
                    ${tvjIcon("gavel")}<span>تأكيد الإقصاء (${escapeHtml((accused[0] && accused[0].name) || "المُتّهم")})</span>
                  </button>
                `
            }
            <button type="button" id="tvj-btn-mafia-acquit" class="tvj-btn tvj-btn-success tvj-btn-lg" data-party-host-act="mafia_acquit_night">
              ${tvjIcon("shield")}<span>تبرئة والانتقال لليل</span>
            </button>
          `;
        } else if (phase === "day_result") {
          primaryButtons = `
            <button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-party-host-act="mafia_next_night">
              ${tvjIcon("moon")}<span>الانتقال لليلة ${(Number(pub.nightNumber) || 1) + 1}</span>
            </button>
          `;
        } else if (phase === "summary") {
          primaryButtons = `
            <div class="tvj-ctrl-grid-2">
              <button type="button" class="tvj-btn tvj-btn-primary" data-party-host-act="mafia_replay">${tvjIcon("repeat")}<span>جولة جديدة</span></button>
              <button type="button" class="tvj-btn tvj-btn-success" data-party-host-act="end_to_recap">${tvjIcon("camera")}<span>بطاقة الستوري 9:16</span></button>
            </div>
          `;
        }
      }

      const isNarratorMuted = Boolean(this.room && this.room.meta && this.room.meta.narratorMuted);
      return `
        <section class="tvj-card tvj-party-host-bar">
          <div class="tvj-section-head-inline">
            <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("crown")}<span>تحكم المُقدّم — ${isCharades ? "من غير كلام" : isOol ? "مين برا السالفة" : "المافيا"}</span></h3>
            <span class="tvj-pill is-gold">${escapeHtml(pub.categoryName || "")}</span>
          </div>
          ${primaryButtons}
          ${
            !isCharades && !isOol
              ? `
                <button type="button" id="tvj-btn-mute-narrator" class="tvj-btn ${isNarratorMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                  ${isNarratorMuted ? `${tvjIcon("mic-off")}<span>صوت الراوي: مكتوم</span>` : `${tvjIcon("mic")}<span>صوت الراوي: مفعّل</span>`}
                </button>
              `
              : ""
          }
          <div class="tvj-ctrl-grid-2">
            <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
              ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
            </button>
            <button type="button" class="tvj-btn tvj-btn-danger-ghost" data-party-host-act="exit_lobby">
              ${tvjIcon("home")}<span>العودة للوبي</span>
            </button>
          </div>
        </section>
      `;
    }

    /**
     * يبني محتوى الوجه الأمامي للبطاقة السرية لحظة الضغط المطوّل فقط (Zero-Leak)
     * يُستدعى فقط عندما تكون this.secretPeeking === true ويُحذف من الـ DOM فور الإفلات.
     */
    _resolveEffectiveSecret(pub, secret) {
      const isCharades = pub && pub.gameType === "charades";
      const sync = window.TaaleelahTvRoomSync;
      let effectiveSecret = secret;
      if (
        isCharades &&
        (!effectiveSecret || !effectiveSecret.secretWord) &&
        sync &&
        sync._isCurrentHost() &&
        pub.actorPlayerId === this.playerId
      ) {
        const bundle = sync.getHostPartyBundle();
        if (bundle && bundle.hostPrivate && bundle.hostPrivate.currentCard) {
          effectiveSecret = {
            roundId: pub.roundId,
            isActor: true,
            ...bundle.hostPrivate.currentCard
          };
        }
      }
      return effectiveSecret;
    }

    _getPeekCardMeta(pub, effectiveSecret) {
      if (!pub || !effectiveSecret) return null;
      if (pub.gameType === "out_of_loop") {
        return effectiveSecret.isOutOfLoop
          ? PARTY_CARDS_MANIFEST.out_of_loop_impostor
          : PARTY_CARDS_MANIFEST.out_of_loop_insider;
      }
      if (pub.gameType === "mafia") {
        return resolveMafiaCardMeta(effectiveSecret.role);
      }
      return null;
    }

    _buildSecretFrontFaceHtml(pub, effectiveSecret) {
      if (!pub || !effectiveSecret) return "";
      const isCharades = pub.gameType === "charades";
      const isOol = pub.gameType === "out_of_loop";

      if (isCharades) {
        return `
          <div class="tvj-secret-revealed is-safe">
            <span class="tvj-secret-big-ico">🎭</span>
            <span class="tvj-secret-mini-lbl">${escapeHtml(effectiveSecret.categoryName || pub.categoryName || "من غير كلام")} • ${escapeHtml(effectiveSecret.wordCountHint || pub.wordCountHint || "")}</span>
            <strong class="tvj-secret-word-huge">${escapeHtml(effectiveSecret.secretWord || "")}</strong>
            ${
              effectiveSecret.explanation
                ? `<p>💡 فكرة للتمثيل: ${escapeHtml(effectiveSecret.explanation)}</p>`
                : effectiveSecret.hint
                  ? `<p>💡 تلميح: ${escapeHtml(effectiveSecret.hint)}</p>`
                  : `<p>مثّل الكلمة بالحركات فقط بدون كلام! 🤫</p>`
            }
          </div>
        `;
      }

      if (isOol) {
        const isImpostor = Boolean(effectiveSecret.isOutOfLoop);
        const cardMeta = isImpostor
          ? PARTY_CARDS_MANIFEST.out_of_loop_impostor
          : PARTY_CARDS_MANIFEST.out_of_loop_insider;
        const catName = effectiveSecret.categoryName || pub.categoryName || "";

        if (isImpostor) {
          return `
            <div class="tvj-party-art-face is-impostor-card card-impostor-reveal" style="--card-accent:${cardMeta.accentColor};--card-glow:${cardMeta.glowColor};">
              <div class="tvj-card-impostor-pulse" aria-hidden="true"></div>
              <img
                class="tvj-party-art-img"
                src="${cardMeta.file}"
                width="${cardMeta.width}"
                height="${cardMeta.height}"
                loading="eager"
                decoding="async"
                alt="أنت برا السالفة"
              />
              <div class="tvj-party-art-fallback is-danger" aria-hidden="true">
                <span class="tvj-secret-big-ico">🎭</span>
              </div>
              <div class="tvj-card-foil-shimmer is-impostor-shimmer" aria-hidden="true"></div>
              <div class="tvj-party-art-scrim is-impostor-scrim">
                <span class="tvj-party-art-badge is-danger">🔥 كشف سري</span>
                <strong class="tvj-party-art-title is-impostor-title">🎭 أنت برا السالفة!</strong>
                <div class="tvj-party-art-cat-pill">الفئة: <strong>${escapeHtml(catName)}</strong></div>
                <p class="tvj-party-art-desc">حاول الاندماج واكتشف الكلمة السرية بذكاء!</p>
              </div>
            </div>
          `;
        }

        return `
          <div class="tvj-party-art-face is-insider-card" style="--card-accent:${cardMeta.accentColor};--card-glow:${cardMeta.glowColor};">
            <div class="tvj-card-insider-aura" aria-hidden="true"></div>
            <img
              class="tvj-party-art-img"
              src="${cardMeta.file}"
              width="${cardMeta.width}"
              height="${cardMeta.height}"
              loading="eager"
              decoding="async"
              alt="أنت داخل السالفة"
            />
            <div class="tvj-party-art-fallback is-safe" aria-hidden="true">
              <span class="tvj-secret-big-ico">🔑</span>
            </div>
            <div class="tvj-card-foil-shimmer is-insider-shimmer" aria-hidden="true"></div>
            <div class="tvj-party-art-scrim is-insider-scrim">
              <span class="tvj-party-art-badge is-safe">🔑 الكلمة السرية • ${escapeHtml(catName)}</span>
              <strong class="tvj-party-art-word">${escapeHtml(effectiveSecret.word || "")}</strong>
              <p class="tvj-party-art-desc">تكلّم بذكاء بدون كشف الكلمة لمن هو برا السالفة!</p>
            </div>
          </div>
        `;
      }

      // لعبة المافيا — بطاقة الدور الفنية الفاخرة
      const isMafiaSide = effectiveSecret.role === "mafia" || effectiveSecret.role === "silencer";
      const cardMeta = resolveMafiaCardMeta(effectiveSecret.role);
      return `
        <div class="tvj-party-art-face is-mafia-role-card is-role-${escapeHtml(effectiveSecret.role || "citizen")}" style="--card-accent:${cardMeta.accentColor};--card-glow:${cardMeta.glowColor};">
          <img
            class="tvj-party-art-img"
            src="${cardMeta.file}"
            width="${cardMeta.width}"
            height="${cardMeta.height}"
            loading="eager"
            decoding="async"
            alt="${escapeHtml(effectiveSecret.roleLabel || cardMeta.titleAr)}"
          />
          <div class="tvj-party-art-fallback ${isMafiaSide ? "is-danger" : "is-safe"}" aria-hidden="true">
            <span class="tvj-secret-big-ico">${escapeHtml(effectiveSecret.roleIcon || "🎭")}</span>
          </div>
          <div class="tvj-card-foil-shimmer" aria-hidden="true"></div>
          <div class="tvj-party-art-scrim">
            <span class="tvj-party-art-badge ${isMafiaSide ? "is-danger" : "is-safe"}">${isMafiaSide ? "دورك السري • فريق المافيا" : "دورك السري • المدينة"}</span>
            <strong class="tvj-party-art-title">${escapeHtml(effectiveSecret.roleLabel || cardMeta.titleAr)}</strong>
            <p class="tvj-party-art-desc">${escapeHtml(effectiveSecret.roleDescription || "")}</p>
            ${
              isMafiaSide && Array.isArray(effectiveSecret.mafiaAllies) && effectiveSecret.mafiaAllies.length > 0
                ? `<div class="tvj-allies-pill">🤝 زملاؤك: <strong>${escapeHtml(effectiveSecret.mafiaAllies.join("، "))}</strong></div>`
                : ""
            }
          </div>
        </div>
      `;
    }

    _wirePartyArtFallbacks(container) {
      if (!container) return;
      container.querySelectorAll("img.tvj-party-art-img").forEach((img) => {
        const markFallback = () => {
          img.hidden = true;
          const face = img.closest(".tvj-party-art-face");
          if (face) face.classList.add("is-img-fallback");
        };
        if (img.complete && img.naturalWidth === 0) {
          markFallback();
        } else {
          img.addEventListener("error", markFallback, { once: true });
        }
      });
      container.querySelectorAll("img.tvj-cat-card-img").forEach((img) => {
        const fallbackCover = "src/assets/brand/default-card-cover.webp";
        const onErr = () => {
          if (img.dataset.fallbackApplied) return;
          img.dataset.fallbackApplied = "1";
          img.src = fallbackCover;
        };
        if (img.complete && img.naturalWidth === 0) onErr();
        else img.addEventListener("error", onErr, { once: true });
      });
    }

    /**
     * بطاقة الدور/الكلمة السرية بدرع الخصوصية ثلاثي الأبعاد «اضغط مطولاً للكشف» (3D Flip Hold-to-Peek)
     * - Zero-Leak: لا تظهر أي صورة أو كلمة أو دور سري في DOM إلا لحظة الضغط المطوّل فقط!
     */
    _renderSecretShieldCardHtml(pub, secret) {
      const effectiveSecret = this._resolveEffectiveSecret(pub, secret);

      if (!effectiveSecret || effectiveSecret.roundId !== pub.roundId) {
        return `
          <section class="tvj-card tvj-secret-card">
            <p class="tvj-empty-note">🔐 جاري تحميل بطاقتك السرية...</p>
          </section>
        `;
      }
      const isCharades = pub.gameType === "charades";
      const isOol = pub.gameType === "out_of_loop";
      const isPartyArtCard = !isCharades;
      const isPeeking = Boolean(this.secretPeeking);
      const isReady = Boolean(pub.readyPlayerIds && pub.readyPlayerIds[this.playerId]);
      const showReadyBtn = pub.phase === "reveal" || pub.phase === "role_reveal";
      const activeMeta = isPeeking && isPartyArtCard ? this._getPeekCardMeta(pub, effectiveSecret) : null;
      const peekStyleAttr = activeMeta
        ? ` style="--card-accent:${activeMeta.accentColor};--card-glow:${activeMeta.glowColor};"`
        : "";
      const revealedFrontHtml = isPeeking ? this._buildSecretFrontFaceHtml(pub, effectiveSecret) : "";
      const ctaLabel = isCharades
        ? "اضغط مطولاً لكشف الكلمة للتمثيل"
        : "اضغط مطولاً لكشف بطاقتك";

      return `
        <section class="tvj-card tvj-secret-card${isPartyArtCard ? " is-has-3d-card" : ""}">
          <button
            type="button"
            id="tvj-secret-shield"
            class="tvj-secret-shield-btn${isPartyArtCard ? " is-3d-flip-card" : ""}${isPeeking ? " is-peeking" : ""}"
            aria-pressed="${isPeeking ? "true" : "false"}"
            aria-label="${escapeHtml(ctaLabel)}"${peekStyleAttr}
          >
            ${
              isPartyArtCard
                ? `
                  <span class="tvj-flip-card-inner">
                    <span class="tvj-flip-face tvj-flip-face-back">
                      <span class="tvj-shield-frame-ornament" aria-hidden="true"></span>
                      <span class="tvj-shield-brand-tag">تعليلة • درع الخصوصية</span>
                      <span class="tvj-shield-emblem-wrap">${getTvJoinCrescentSvg()}</span>
                      <span class="tvj-shield-cta-pill">${tvjIcon("eye")}<span>${ctaLabel}</span></span>
                      <small class="tvj-shield-privacy-note">${tvjIcon("lock")}<span>تختفي البطاقة فوراً عند رفع إصبعك لحماية خصوصيتك</span></small>
                    </span>
                    <span id="tvj-secret-front-slot" class="tvj-flip-face tvj-flip-face-front">${revealedFrontHtml}</span>
                  </span>
                `
                : isPeeking
                  ? revealedFrontHtml
                  : `
                    <span class="tvj-shield-ico" aria-hidden="true">${tvjIcon("eye", "tvj-wait-svg")}</span>
                    <strong>${ctaLabel}</strong>
                    <small class="tvj-inline-label">${tvjIcon("lock")}<span>تختفي البطاقة فوراً عند رفع إصبعك لحماية خصوصيتك</span></small>
                  `
            }
          </button>
          ${
            showReadyBtn
              ? `<button type="button" id="tvj-btn-party-ready" class="tvj-btn ${isReady ? "tvj-btn-secondary" : "tvj-btn-success"} tvj-btn-lg" ${isReady ? "disabled" : ""}>
                  ${tvjIcon("check-circle")}<span>${isReady ? "أنت جاهز — بانتظار البقية..." : "جاهز"}</span>
                </button>`
              : ""
          }
        </section>
      `;
    }

    _renderPartyPlayerStageHtml(pub, secret, players) {
      const phase = pub.phase;
      const isOol = pub.gameType === "out_of_loop";
      const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
      const isAlive = aliveIds.includes(this.playerId);
      const playersById = new Map(players.map((p) => [p.id, p]));
      const sync = window.TaaleelahTvRoomSync;
      const remSec =
        Number(pub.phaseEndsAtServer) > 0
          ? Math.max(0, Math.ceil((Number(pub.phaseEndsAtServer) - (sync ? sync.getServerNow() : Date.now())) / 1000))
          : 0;

      const timerHeader =
        Number(pub.phaseEndsAtServer) > 0
          ? `
            <div class="tvj-party-timer-strip">
              <span>${escapeHtml(pub.categoryIcon || "🎭")} ${escapeHtml(pub.categoryName || "")}</span>
              <strong id="tvj-timer-clock" class="${remSec > 0 && remSec <= 8 ? "is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
          `
          : "";

      let bodyHtml = "";
      const isCharades = pub.gameType === "charades";

      if (pub.gameType === "audience_challenge") {
        if (phase === "faceoff") {
          const buzzer = (this.room && this.room.buzzer) || {};
          const bw = pub.buzzWinner || null;
          const isWinner = Boolean((buzzer.locked && buzzer.winnerId === this.playerId) || (bw && bw.playerId === this.playerId));
          const someoneElseWon = Boolean(
            (buzzer.locked && buzzer.winnerId && buzzer.winnerId !== this.playerId) ||
              (bw && bw.playerId && bw.playerId !== this.playerId)
          );
          const canBuzz = Boolean(buzzer.open && !buzzer.locked && !bw && !this.buzzBusy);
          const winName = (bw && bw.name) || buzzer.winnerName || "لاعب آخر";
          const msTxt = bw && bw.reactionMs != null ? ` (${bw.reactionMs}ms)` : "";
          let bClass = "is-closed";
          let bIco = tvjIcon("lock", "tvj-buzzer-svg");
          let bMain = "الجرس مغلق حالياً";
          let bSub = "انتظر إعادة فتح الجرس من المُقدّم";
          if (isWinner) {
            bClass = `is-won${this._winFlashActive ? " is-flash" : ""}`;
            bIco = tvjIcon("trophy", "tvj-buzzer-svg");
            bMain = `أنت الأسرع!${msTxt}`;
            bSub = "قدّم إجابتك للمُقدّم بصوت واضح الآن!";
          } else if (someoneElseWon) {
            bClass = "is-lost";
            bIco = tvjIcon("zap", "tvj-buzzer-svg");
            bMain = `سبقك ${winName}!${msTxt}`;
            bSub = "تم قفل الجرس — استعد للمواجهة أو الجولة";
          } else if (canBuzz) {
            bClass = "is-open";
            bIco = tvjIcon("bell", "tvj-buzzer-svg");
            bMain = "BUZZ!";
            bSub = "اضغط بأقصى سرعة للفوز بالمواجهة!";
          }
          const teamNames = Array.isArray(pub.teamNames) ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
          const scores = Array.isArray(pub.scores) ? pub.scores : [0, 0];
          bodyHtml = `
            <section class="tvj-card tvj-feud-public-card">
              <div class="tvj-feud-mini-scorebar is-inline">
                <div class="tvj-feud-ms-team is-a"><span class="tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames[0])}</span></span><strong>${Number(scores[0]) || 0}</strong></div>
                <div class="tvj-feud-ms-pot"><span>الجولة ${pub.roundNumber || 1} (×${pub.multiplier || 1})</span><strong>${Number(pub.roundPot) || 0}</strong></div>
                <div class="tvj-feud-ms-team is-b"><span class="tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames[1])}</span></span><strong>${Number(scores[1]) || 0}</strong></div>
              </div>
              <div class="tvj-pill is-gold" style="align-self:center;">${tvjIcon("zap")}<span>مواجهة الجرس (Face-Off)</span></div>
              <h3 class="tvj-feud-q-title">${escapeHtml(pub.question || "")}</h3>
            </section>
            <section class="tvj-buzzer-stage">
              <button
                type="button"
                id="tvj-buzzer-btn"
                class="tvj-huge-buzzer ${bClass}"
                ${canBuzz ? "" : "disabled"}
                aria-live="assertive"
              >
                <span class="tvj-buzzer-ico" aria-hidden="true">${bIco}</span>
                <strong class="tvj-buzzer-main">${escapeHtml(bMain)}</strong>
                <span class="tvj-buzzer-sub">${escapeHtml(bSub)}</span>
              </button>
            </section>
          `;
        } else {
          bodyHtml = this._renderFeudPublicBoardForMobileHtml(pub, { isAudience: false });
        }
        return `${timerHeader}${bodyHtml}`;
      }

      if (isCharades) {
        const isActor = pub.actorPlayerId === this.playerId;
        const isHostSelf = Boolean(this.room && this.room.meta && this.room.meta.hostId === this.playerId);
        const teamNames = pub.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
        const actorTeamLabel = pub.actorTeam === "B" ? `🟠 ${teamNames.B}` : `🔵 ${teamNames.A}`;

        if (phase === "revealed") {
          const rb = pub.revealBanner || {};
          bodyHtml = `
            <section class="tvj-card tvj-party-summary-card">
              <div class="tvj-wait-ico">${escapeHtml(rb.icon || "🎭")}</div>
              <h2>${escapeHtml(rb.title || "تم كشف الكلمة")}</h2>
              <p>${escapeHtml(rb.subtitle || "")}</p>
              ${
                isActor && !isHostSelf
                  ? `<button type="button" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-charades-actor-act="next_card">▶️ الكلمة التالية</button>`
                  : ""
              }
            </section>
          `;
        } else if (isActor) {
          bodyHtml = `
            <section class="tvj-card tvj-turn-pair-card">
              <span class="tvj-pill is-gold">🎬 دورك في التمثيل! (${escapeHtml(actorTeamLabel)})</span>
              <p class="tvj-subtitle">الكلمة السرية محمية عن التلفزيون وبقية اللاعبين — اضغط مطولاً لرؤيتها:</p>
            </section>
            ${this._renderSecretShieldCardHtml(pub, secret)}
            ${
              !isHostSelf
                ? `
                  <section class="tvj-card tvj-controls-card">
                    <div class="tvj-ctrl-grid-2">
                      <button type="button" class="tvj-btn tvj-btn-success tvj-btn-lg" data-charades-actor-act="correct">✅ صح (+100)</button>
                      <button type="button" class="tvj-btn tvj-btn-amber tvj-btn-lg" data-charades-actor-act="skip">⏭️ تخطي</button>
                    </div>
                  </section>
                `
                : ""
            }
          `;
        } else {
          bodyHtml = `
            <section class="tvj-card tvj-party-summary-card">
              <div class="tvj-wait-ico">🎭</div>
              <h2>الممثّل الآن: ${escapeHtml(pub.actorName || "لاعب")}</h2>
              <p>${escapeHtml(actorTeamLabel)} • الفئة: <strong>${escapeHtml(pub.categoryName || "")}</strong> • ${escapeHtml(pub.wordCountHint || "")}</p>
              <div class="tvj-alert is-info">🤫 خمّنوا الكلمة من حركات الممثّل — الكلمة مخفية تماماً عن الشاشة!</div>
            </section>
          `;
        }
      } else if (isOol) {
        if (phase === "reveal") {
          bodyHtml = this._renderSecretShieldCardHtml(pub, secret);
        } else if (phase === "discussion") {
          const pair = pub.turnPair;
          bodyHtml = `
            ${
              pair
                ? `
                  <section class="tvj-card tvj-turn-pair-card">
                    <span class="tvj-pill is-gold">💬 دور السؤال الآن (${(Number(pair.index) || 0) + 1}/${Number(pair.total) || 1})</span>
                    <div class="tvj-pair-names">
                      <strong>${escapeHtml(pair.askerName)}</strong>
                      <span>يسأل ⬅️</span>
                      <strong>${escapeHtml(pair.targetName)}</strong>
                    </div>
                  </section>
                `
                : ""
            }
            ${this._renderSecretShieldCardHtml(pub, secret)}
          `;
        } else if (phase === "voting") {
          const hasVoted = Boolean(pub.votedPlayerIds && pub.votedPlayerIds[this.playerId]);
          const targets = aliveIds.filter((id) => id !== this.playerId).map((id) => playersById.get(id)).filter(Boolean);
          bodyHtml = `
            <section class="tvj-card tvj-vote-card">
              <h2 class="tvj-section-title">🗳️ التصويت السري: مين برا السالفة؟</h2>
              ${
                hasVoted
                  ? `<div class="tvj-alert is-success">✅ تم تسجيل صوتك السري! بانتظار بقية اللاعبين...</div>`
                  : `
                    <p class="tvj-subtitle">اختر اللاعب الذي تظنه خارج السالفة (صوتك سري ولن يظهر لأحد):</p>
                    <div class="tvj-vote-list">
                      ${targets
                        .map(
                          (t) => `
                        <button type="button" class="tvj-btn tvj-btn-secondary tvj-vote-opt-btn" data-party-vote="${escapeHtml(t.id)}">
                          🎯 ${escapeHtml(t.name)}
                        </button>
                      `
                        )
                        .join("")}
                    </div>
                  `
              }
            </section>
          `;
        } else if (phase === "final_guess") {
          const isOut = Boolean(secret && secret.isOutOfLoop);
          const options = (secret && Array.isArray(secret.guessOptions)) ? secret.guessOptions : [];
          const alreadyGuessed = this._submittedActionKey === `${pub.roundId}:final_guess`;
          bodyHtml = `
            <section class="tvj-card tvj-vote-card">
              <h2 class="tvj-section-title">🎯 فرصة التخمين الأخيرة!</h2>
              ${
                isOut
                  ? alreadyGuessed
                    ? `<div class="tvj-alert is-success">✅ تم إرسال تخمينك! جاري كشف النتيجة على التلفزيون...</div>`
                    : `
                      <p class="tvj-subtitle">أنت برا السالفة! خمّن الكلمة السرية الصحيحة لتخطف الفوز (+150 نقطة):</p>
                      <div class="tvj-ctrl-grid-2">
                        ${options
                          .map(
                            (w) => `
                          <button type="button" class="tvj-btn tvj-btn-gold" data-ool-guess="${escapeHtml(w)}">
                            ${escapeHtml(w)}
                          </button>
                        `
                          )
                          .join("")}
                      </div>
                    `
                  : `
                    <div class="tvj-alert is-info">
                      🕵️ تم كشف: <strong>${escapeHtml((pub.exposedOutOfLoopNames || []).join(" و "))}</strong> — بانتظار تخمين الكلمة السرية!
                    </div>
                  `
              }
            </section>
          `;
        } else if (phase === "summary") {
          const rb = pub.revealBanner || {};
          bodyHtml = `
            <section class="tvj-card tvj-party-summary-card">
              <div class="tvj-wait-ico">${escapeHtml(rb.icon || "🏆")}</div>
              <h2>${escapeHtml(rb.title || "انتهت الجولة!")}</h2>
              <p>${escapeHtml(rb.subtitle || "")}</p>
            </section>
          `;
        }
      } else {
        // لعبة المافيا (Mafia — الجولة الأولى بلا إقصاء + المُسكّت + الدفاع وإعادة التصويت)
        const isSilencedSelf = Boolean(pub.silencedPlayerId && pub.silencedPlayerId === this.playerId);
        const silencedDayBanner = isSilencedSelf
          ? `<div id="tvj-silenced-self-alert" class="tvj-alert is-error" role="alert">🤐 أنت مُسكّت هذه الجولة! ممنوع الكلام — يمكنك التصويت سراً والتفاعل فقط</div>`
          : pub.silencedPlayerName
            ? `<div class="tvj-alert is-warn">🤐 اللاعب المُسكّت في هذه الجولة: <strong>${escapeHtml(pub.silencedPlayerName)}</strong> (ممنوع يتكلم)</div>`
            : "";

        if (phase === "role_reveal") {
          bodyHtml = this._renderSecretShieldCardHtml(pub, secret);
        } else if (phase === "night") {
          const nightNum = Number(pub.nightNumber) || 1;
          const isRoundOne = nightNum === 1;
          const step = pub.nightStep || "night_intro";
          const stage = pub.nightStepStage || "active";
          const stepActionPhase = pub.nightStepActionPhase || `night_${nightNum}`;
          const stepKey = `${pub.roundId}:${stepActionPhase}`;
          const hasActedStep = this._submittedNightSteps.has(stepKey);
          const hasValidSecret = Boolean(secret && secret.roundId === pub.roundId && secret.role);
          const myRole = hasValidSecret ? secret.role : "citizen";
          const allyIdsArr = Array.isArray(secret && secret.mafiaAllyIds) ? secret.mafiaAllyIds : [];
          const allyIdSet = new Set(allyIdsArr);
          const lastSilencedId = (secret && secret.lastSilencedPlayerId) || null;
          const detRes = secret && secret.detectiveResult && Number(secret.detectiveResult.nightNumber) === nightNum
            ? secret.detectiveResult
            : null;
          const hasAliveMafiaAlly = allyIdsArr.some((id) => aliveIds.includes(id));
          const canSilencerKill = Boolean(!isRoundOne && myRole === "silencer" && ((secret && secret.silencerCanKill) || !hasAliveMafiaAlly));

          const isMyMafiaTurn =
            isAlive &&
            hasValidSecret &&
            step === "mafia_turn" &&
            stage === "active" &&
            (isRoundOne
              ? myRole === "mafia" || myRole === "silencer"
              : myRole === "mafia" || (myRole === "silencer" && canSilencerKill));
          const isMySilencerTurn = isAlive && hasValidSecret && step === "silencer_turn" && stage === "active" && myRole === "silencer";
          const isMyDoctorTurn = isAlive && hasValidSecret && step === "doctor_turn" && stage === "active" && myRole === "doctor";
          const isMyDetectiveTurn = isAlive && hasValidSecret && step === "detective_turn" && stage === "active" && myRole === "detective";

          if (!hasValidSecret && isAlive) {
            if (sync && typeof sync.refreshMyPartySecret === "function") {
              sync.refreshMyPartySecret(pub.roundId).catch(() => {});
            }
            bodyHtml = `
              <section class="tvj-card tvj-night-card">
                <span class="tvj-pill is-gold">🌙 الليلة ${nightNum}</span>
                <div class="tvj-wait-ico">🔐</div>
                <h2>جاري مزامنة دورك السري...</h2>
                <p>لحظة واحدة بينما يتم تحميل بطاقة دورك من السيرفر بشكل آمن.</p>
              </section>
            `;
          } else if (!isAlive) {
            bodyHtml = `
              <section class="tvj-card tvj-night-card">
                <span class="tvj-pill">🌙 الليلة ${nightNum}</span>
                <div class="tvj-wait-ico">👻</div>
                <h2>المدينة نائمة...</h2>
                <p>تم إقصاؤك سابقاً — راقب مجريات الليل بصمت تام دون كشف أي أسرار.</p>
              </section>
            `;
          } else if (isMyMafiaTurn) {
            if (isRoundOne) {
              bodyHtml = `
                <section id="tvj-active-night-turn" class="tvj-card tvj-night-card is-my-turn" data-active-role-turn="mafia">
                  <span class="tvj-pill is-gold">🕵️ دورك الآن • الليلة الأولى (تعارف فقط)</span>
                  <div class="tvj-wait-ico">🕵️</div>
                  <h2>المافيا يصحون الآن للتعارف فقط</h2>
                  <p>لا يوجد اغتيال في الليلة الأولى — تعرّف على زملائك في فريق المافيا ثم اضغط «تم التعارف ✅».</p>
                  ${
                    secret && Array.isArray(secret.mafiaAllies) && secret.mafiaAllies.length > 0
                      ? `<div class="tvj-allies-pill">🤝 زملاؤك في فريق المافيا: <strong>${escapeHtml(secret.mafiaAllies.join("، "))}</strong></div>`
                      : `<div class="tvj-allies-pill">🕵️ أنت المافيا الوحيد في هذه الجولة!</div>`
                  }
                  ${
                    hasActedStep
                      ? `<div class="tvj-alert is-success">✅ تم تأكيد التعارف — بانتظار بقية زملائك...</div>`
                      : `<button type="button" id="tvj-btn-mafia-intro-ok" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-mafia-night-target="none" data-mafia-action-type="intro_ok" data-mafia-step-phase="${escapeHtml(stepActionPhase)}">✅ تم التعارف</button>`
                  }
                </section>
              `;
            } else {
              const targets = aliveIds
                .filter((id) => id !== this.playerId && !allyIdSet.has(id))
                .map((id) => playersById.get(id))
                .filter(Boolean);
              bodyHtml = `
                <section id="tvj-active-night-turn" class="tvj-card tvj-night-card is-my-turn" data-active-role-turn="mafia">
                  <span class="tvj-pill is-gold">🕵️ دورك الآن • الليلة ${nightNum}</span>
                  <h2 class="tvj-section-title">🕵️ دور المافيا: اختر ضحية الليلة سراً</h2>
                  ${
                    secret && Array.isArray(secret.mafiaAllies) && secret.mafiaAllies.length > 0
                      ? `<div class="tvj-allies-pill">🤝 زملاؤك في فريق المافيا: <strong>${escapeHtml(secret.mafiaAllies.join("، "))}</strong></div>`
                      : ""
                  }
                  ${
                    hasActedStep
                      ? `<div class="tvj-alert is-success">✅ تم تسجيل اختيار الاغتيال — ارجع للنوم بصمت...</div>`
                      : `
                        <div class="tvj-vote-list">
                          ${targets
                            .map(
                              (t) => `
                            <button
                              type="button"
                              class="tvj-btn tvj-btn-danger-ghost tvj-vote-opt-btn"
                              data-mafia-night-target="${escapeHtml(t.id)}"
                              data-mafia-action-type="kill"
                              data-mafia-step-phase="${escapeHtml(stepActionPhase)}"
                            >
                              🎯 ${escapeHtml(t.name)}
                            </button>
                          `
                            )
                            .join("")}
                        </div>
                      `
                  }
                </section>
              `;
            }
          } else if (isMySilencerTurn) {
            const targets = aliveIds
              .filter((id) => id !== this.playerId && !allyIdSet.has(id))
              .map((id) => playersById.get(id))
              .filter(Boolean);
            bodyHtml = `
              <section id="tvj-active-night-turn" class="tvj-card tvj-night-card is-my-turn" data-active-role-turn="silencer">
                <span class="tvj-pill is-gold">🤐 دورك الآن • الليلة ${nightNum}</span>
                <h2 class="tvj-section-title">🤐 دور المُسكّت: اختر من ستُسكِته غداً</h2>
                ${
                  secret && Array.isArray(secret.mafiaAllies) && secret.mafiaAllies.length > 0
                    ? `<div class="tvj-allies-pill">🤝 فريق المافيا: <strong>${escapeHtml(secret.mafiaAllies.join("، "))}</strong></div>`
                    : ""
                }
                ${
                  hasActedStep
                    ? `<div class="tvj-alert is-success">✅ تم تسجيل التسكيت بسرية تامة — ارجع للنوم...</div>`
                    : `
                      <div class="tvj-vote-list">
                        ${targets
                          .map((t) => {
                            const isBlockedPrev = Boolean(lastSilencedId && t.id === lastSilencedId);
                            return `
                              <button
                                type="button"
                                class="tvj-btn ${isBlockedPrev ? "tvj-btn-ghost" : "tvj-btn-danger-ghost"} tvj-vote-opt-btn"
                                data-mafia-night-target="${escapeHtml(t.id)}"
                                data-mafia-action-type="silence"
                                data-mafia-step-phase="${escapeHtml(stepActionPhase)}"
                                ${isBlockedPrev ? "disabled" : ""}
                              >
                                ${isBlockedPrev ? `🚫 ${escapeHtml(t.name)} (تم تسكيته الجولة السابقة)` : `🤐 تسكيت ${escapeHtml(t.name)}`}
                              </button>
                            `;
                          })
                          .join("")}
                      </div>
                    `
                }
              </section>
            `;
          } else if (isMyDoctorTurn) {
            const targets = aliveIds.map((id) => playersById.get(id)).filter(Boolean);
            bodyHtml = `
              <section id="tvj-active-night-turn" class="tvj-card tvj-night-card is-my-turn" data-active-role-turn="doctor">
                <span class="tvj-pill is-gold">🩺 دورك الآن • الليلة ${nightNum}${isRoundOne ? " (حماية تدريبية)" : ""}</span>
                <h2 class="tvj-section-title">🩺 دور الطبيب: اختر من ستحميه هذه الليلة</h2>
                ${isRoundOne ? `<p class="tvj-muted-sub">ملاحظة: الليلة الأولى بلا إقصاء — اختيارك الآن تدريبي لتجربة التسلسل الكامل.</p>` : ""}
                ${
                  hasActedStep
                    ? `<div class="tvj-alert is-success">✅ تمت الحماية بسرية تامة — ارجع للنوم...</div>`
                    : `
                      <div class="tvj-vote-list">
                        ${targets
                          .map(
                            (t) => `
                          <button
                            type="button"
                            class="tvj-btn tvj-btn-secondary tvj-vote-opt-btn"
                            data-mafia-night-target="${escapeHtml(t.id)}"
                            data-mafia-action-type="protect"
                            data-mafia-step-phase="${escapeHtml(stepActionPhase)}"
                          >
                            🛡️ ${escapeHtml(t.name)}${t.id === this.playerId ? " (نفسك)" : ""}
                          </button>
                        `
                          )
                          .join("")}
                      </div>
                    `
                }
              </section>
            `;
          } else if (isMyDetectiveTurn) {
            const targets = aliveIds
              .filter((id) => id !== this.playerId)
              .map((id) => playersById.get(id))
              .filter(Boolean);
            bodyHtml = `
              <section id="tvj-active-night-turn" class="tvj-card tvj-night-card is-my-turn" data-active-role-turn="detective">
                <span class="tvj-pill is-gold">🔍 دورك الآن • الليلة ${nightNum}</span>
                <h2 class="tvj-section-title">🔍 دور المحقق: اختر لاعباً للتحقق منه</h2>
                ${
                  detRes
                    ? `
                      <div id="tvj-detective-result" class="tvj-alert ${detRes.isMafia ? "is-error" : "is-success"}" role="status">
                        🔍 نتيجة الفحص السرية: <strong>${escapeHtml(detRes.targetName)}</strong> —
                        <strong>${detRes.isMafia ? "🕵️ مافيا!" : "✅ بريء (مواطن)"}</strong>
                      </div>
                      ${
                        hasActedStep
                          ? `<div class="tvj-alert is-info">✅ تم التحقق — ارجع للنوم الآن...</div>`
                          : `<button type="button" id="tvj-btn-detective-ack" class="tvj-btn tvj-btn-primary tvj-btn-lg" data-mafia-night-target="${escapeHtml(detRes.targetId || "none")}" data-mafia-action-type="inspect_ack" data-mafia-step-phase="${escapeHtml(stepActionPhase)}">✅ فهمت — إنهاء الدور</button>`
                      }
                    `
                    : hasActedStep
                      ? `<div class="tvj-alert is-info">⏳ جاري استلام نتيجة التحقق السرية...</div>`
                      : `
                        <div class="tvj-vote-list">
                          ${targets
                            .map(
                              (t) => `
                            <button
                              type="button"
                              class="tvj-btn tvj-btn-secondary tvj-vote-opt-btn"
                              data-mafia-night-target="${escapeHtml(t.id)}"
                              data-mafia-action-type="inspect"
                              data-mafia-step-phase="${escapeHtml(stepActionPhase)}"
                            >
                              🔍 ${escapeHtml(t.name)}
                            </button>
                          `
                            )
                            .join("")}
                        </div>
                      `
                }
              </section>
            `;
          } else {
            // شاشة ليل موحّدة هادئة لبقية اللاعبين أثناء نومهم (أو انتظار تأكيد المُقدّم) لضمان Zero-Leak
            bodyHtml = `
              <section class="tvj-card tvj-night-card">
                <span class="tvj-pill is-gold">🌙 الليلة ${nightNum}</span>
                <div class="tvj-wait-ico">${step === "night_awaiting_host" ? "🌅" : "🌙"}</div>
                <h2>${step === "night_awaiting_host" ? "انتهت جميع أدوار الليل..." : "المدينة نائمة... أغمض عينيك"}</h2>
                <p>${
                  step === "night_awaiting_host"
                    ? "بانتظار المُقدّم لتأكيد انتهاء الليل وبدء النقاش النهاري."
                    : "شاشة ليل موحّدة لحماية هويتك — انتظر دورك أو استمع للراوي على التلفزيون."
                }</p>
              </section>
            `;
          }
        } else if (phase === "day_reveal" || phase === "day_discussion" || phase === "day_result") {
          const rb = pub.revealBanner || {};
          bodyHtml = `
            ${silencedDayBanner}
            <section class="tvj-card tvj-party-summary-card">
              <div class="tvj-wait-ico">${escapeHtml(rb.icon || "☀️")}</div>
              <h2>${escapeHtml(rb.title || (phase === "day_discussion" ? "💬 وقت النقاش في المدينة!" : "☀️ أشرق الصباح"))}</h2>
              <p>${escapeHtml(rb.subtitle || "ناقشوا المشتبه بهم قبل بدء التصويت!")}</p>
              ${!isAlive ? `<div class="tvj-alert is-warn">💀 أنت مُقصى — لا يمكنك التصويت في بقية الجولة.</div>` : ""}
            </section>
            ${this._renderSecretShieldCardHtml(pub, secret)}
          `;
        } else if (phase === "day_defense") {
          const ds = pub.defenseState || {};
          const accused = Array.isArray(ds.accused) ? ds.accused : [];
          const isAccusedSelf = accused.some((a) => a.id === this.playerId);
          bodyHtml = `
            ${silencedDayBanner}
            <section class="tvj-card tvj-party-summary-card tvj-defense-card${isAccusedSelf ? " is-accused-self" : ""}">
              <div class="tvj-wait-ico">⚖️</div>
              ${
                isAccusedSelf
                  ? `
                    <span class="tvj-pill is-danger-soft">⚖️ قفص الاتهام</span>
                    <h2>أنت في قفص الاتهام! دافع عن نفسك الآن</h2>
                    <p>${
                      isSilencedSelf
                        ? "🤐 أنت مُسكّت هذه الجولة — دافع عن نفسك بالإشارة فقط أمام المدينة!"
                        : "أقنع المدينة ببراءتك قبل أن يقرّر المُقدّم إعادة التصويت أو تأكيد الإقصاء!"
                    }</p>
                  `
                  : `
                    <span class="tvj-pill is-gold">⚖️ مرحلة الدفاع عن النفس</span>
                    <h2>المُتّهم الآن: ${escapeHtml(accused.map((a) => a.name).join(" و ") || "لاعب")}</h2>
                    <p>استمعوا للدفاع جيداً — سيتمكن المُقدّم بعدها من إعادة التصويت أو تأكيد الإقصاء أو التبرئة.</p>
                  `
              }
            </section>
            ${this._renderSecretShieldCardHtml(pub, secret)}
          `;
        } else if (phase === "day_voting") {
          const hasVoted = Boolean(pub.votedPlayerIds && pub.votedPlayerIds[this.playerId]);
          const targets = aliveIds.filter((id) => id !== this.playerId).map((id) => playersById.get(id)).filter(Boolean);
          bodyHtml = `
            ${silencedDayBanner}
            <section class="tvj-card tvj-vote-card">
              ${pub.isRevote ? `<span class="tvj-pill is-gold">🔄 تصويت الإعادة (بعد الدفاع)</span>` : ""}
              <h2 class="tvj-section-title">⚖️ التصويت النهاري: من تشتبه أنه مافيا؟</h2>
              ${
                !isAlive
                  ? `<div class="tvj-alert is-warn">💀 الأحياء فقط يشاركون في التصويت النهاري.</div>`
                  : hasVoted
                    ? `<div class="tvj-alert is-success">✅ تم تسجيل صوتك السري! بانتظار بقية الأحياء...</div>`
                    : `
                      <div class="tvj-vote-list">
                        ${targets
                          .map(
                            (t) => `
                          <button type="button" class="tvj-btn tvj-btn-secondary tvj-vote-opt-btn" data-party-vote="${escapeHtml(t.id)}">
                            ⚖️ التصويت ضد ${escapeHtml(t.name)}${pub.silencedPlayerId === t.id ? " 🤐" : ""}
                          </button>
                        `
                          )
                          .join("")}
                        <button type="button" class="tvj-btn tvj-btn-ghost tvj-vote-opt-btn" data-party-vote="skip">
                          ⏭️ تخطي التصويت
                        </button>
                      </div>
                    `
              }
            </section>
          `;
        } else if (phase === "summary") {
          const rb = pub.revealBanner || {};
          bodyHtml = `
            <section class="tvj-card tvj-party-summary-card">
              <div class="tvj-wait-ico">${escapeHtml(rb.icon || "🏆")}</div>
              <h2>${escapeHtml(rb.title || "نهاية لعبة المافيا!")}</h2>
              <p>${escapeHtml(rb.subtitle || "")}</p>
            </section>
          `;
        }
      }

      return `${timerHeader}${bodyHtml}`;
    }

    _renderHostControllerHtml() {
      const sync = window.TaaleelahTvRoomSync;
      const meta = (this.room && this.room.meta) || {};
      const st = (this.room && this.room.state) || {};
      const buzzer = (this.room && this.room.buzzer) || {};
      const partyPublic = this.room && this.room.partyGame && this.room.partyGame.public;
      const isPartyPlaying = Boolean(meta.status === "playing" && partyPublic && partyPublic.gameType);
      const players = this._getPlayersList();
      const onlineCount = players.filter((p) => p.online !== false).length;
      const activePlayersCount = players.filter((p) => p.online !== false && p.role !== "audience").length;
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const isPlaying = meta.status === "playing";
      const isMuted = Boolean(meta.tvMuted);
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const remSec = this._computeRemainingSec(timer);
      const isTimerRunning = timer.status === "running";
      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      const blockedCount = buzzer.blockedPlayerIds ? Object.keys(buzzer.blockedPlayerIds).length : 0;
      const mainGroups = sync && typeof sync.getMainCategoryGroups === "function" ? sync.getMainCategoryGroups() : [];
      const allSubcats = mainGroups.reduce((acc, g) => acc.concat(g.subcategories || []), []);
      const visibleSubcats =
        this.selectedCategoryId && this.selectedCategoryId !== "all"
          ? (mainGroups.find((g) => g.id === this.selectedCategoryId) || { subcategories: [] }).subcategories
          : allSubcats;
      const isOolPlayingOrEnded = Boolean(partyPublic && partyPublic.gameType === "out_of_loop");
      const hideTeamScoreboard =
        isPartyPlaying ||
        isOolPlayingOrEnded ||
        (!isPlaying && (this.selectedGameId === "out_of_loop" || this.selectedGameId === "mafia"));
      const isBoardTriviaPlaying = Boolean(isPlaying && !isPartyPlaying && st.activeGame === "trivia" && st.board);
      const baseGames = (sync && sync.TV_ROOM_GAMES) || [];
      const games = [
        ...baseGames,
        {
          id: "charades",
          name: "من غير كلام (تمثيل بدون تسريب)",
          icon: "🎭",
          desc: "الكلمة السرية على جوال الممثّل فقط بدرع خصوصية وتُخفى عن التلفزيون"
        },
        {
          id: "out_of_loop",
          name: "مين برا السالفة (شاشات سرية)",
          icon: "🕵️",
          desc: "كلمات سرية على الجوالات بدرع خصوصية وتصويت حي على التلفزيون"
        },
        {
          id: "mafia",
          name: "لعبة المافيا (الليل والنهار)",
          icon: "🕶️",
          desc: "أدوار سرية (مافيا، طبيب، محقق، مواطنين) بدون أي تسريب على الشاشة"
        }
      ];
      const isPartySelected =
        this.selectedGameId === "audience_challenge" ||
        this.selectedGameId === "out_of_loop" ||
        this.selectedGameId === "mafia" ||
        this.selectedGameId === "charades";
      const reactionMs =
        hasWinner && Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;

      const activeRoomTheme =
        (meta.theme && (meta.theme === "retro" || meta.theme === "majlis" || meta.theme === "original")
          ? meta.theme
          : window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
            ? window.TaaleelahTheme.getCurrent()
            : "original") || "original";

      return `
        <div class="tvj-shell tvj-remote-shell">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">${tvjIcon("tv")}<strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-host">${tvjIcon("crown")}<span>المُقدّم</span></span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${tvjConnMarkup(this.connected)}
              </span>
            </div>
            <div class="tvj-topbar-actions">
              ${
                this._isCurrentUserAdmin() && !this._simEmbedMode
                  ? `<button type="button" id="tvj-btn-open-sim" class="tvj-btn tvj-btn-admin-sim tvj-btn-compact">${tvjIcon("flask-conical")}<span>محاكي</span></button>`
                  : ""
              }
              <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
                ${tvjIcon("log-out")}<span>خروج</span>
              </button>
            </div>
          </header>

          <div class="tvj-theme-bar" role="radiogroup" aria-label="تبديل مظهر التلفزيون والغرفة">
            <span class="tvj-theme-bar-label tvj-inline-label">${tvjIcon("palette")}<span>مظهر التلفزيون</span></span>
            <div class="taaleelah-theme-switcher taaleelah-theme-switcher-compact">
              <button type="button" class="theme-choice-btn${activeRoomTheme === "original" ? " active" : ""}" data-tvj-theme="original" role="radio" aria-checked="${activeRoomTheme === "original" ? "true" : "false"}">
                <span class="theme-swatch theme-swatch-original" aria-hidden="true"></span>
                <span class="theme-choice-label">الأصلي</span>
              </button>
              <button type="button" class="theme-choice-btn${activeRoomTheme === "retro" ? " active" : ""}" data-tvj-theme="retro" role="radio" aria-checked="${activeRoomTheme === "retro" ? "true" : "false"}">
                <span class="theme-swatch theme-swatch-retro" aria-hidden="true"></span>
                <span class="theme-choice-label">أركيد</span>
              </button>
              <button type="button" class="theme-choice-btn${activeRoomTheme === "majlis" ? " active" : ""}" data-tvj-theme="majlis" role="radio" aria-checked="${activeRoomTheme === "majlis" ? "true" : "false"}">
                <span class="theme-swatch theme-swatch-majlis" aria-hidden="true"></span>
                <span class="theme-choice-label">مجلس</span>
              </button>
            </div>
          </div>

          ${
            this.transport === "local"
              ? `<div class="tvj-alert is-warn">${tvjIcon("flask-conical")}<span>وضع اختبار محلي نشط (بانتظار نشر قواعد tvRooms في Firebase Console)</span></div>`
              : ""
          }
          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${tvjIcon("check-circle")}<span>${escapeHtml(this.statusBanner)}</span></div>`
              : ""
          }
          ${
            this.errorMsg
              ? `<div class="tvj-alert is-error" role="alert">${tvjIcon("alert-triangle")}<span>${escapeHtml(this.errorMsg)}</span></div>`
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
              ${tvjIcon("gamepad-2")}<span>الريموت والتحكم</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="${this.hostSubTab === "players" ? "true" : "false"}"
              class="tvj-subtab-btn${this.hostSubTab === "players" ? " is-active" : ""}"
              data-host-tab="players"
            >
              ${tvjIcon("users")}<span>الغرفة (${onlineCount})</span>
            </button>
          </nav>

          ${
            this.hostSubTab === "players"
              ? this._renderPlayersRosterPanelHtml(players, buzzer, true)
              : `
                ${
                  hideTeamScoreboard
                    ? ""
                    : `
                <!-- شريط النقاط والصوت السريع -->
                <section class="tvj-card tvj-scoreboard-strip">
                  <div class="tvj-score-box is-team-a${isBoardTriviaPlaying && Number(st.board.activeTeam) === 1 ? " is-active-turn" : ""}">
                    <span class="tvj-score-name tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames.A || "الفريق الأول")}</span>${isBoardTriviaPlaying && Number(st.board.activeTeam) === 1 ? tvjIcon("target") : ""}</span>
                    <strong class="tvj-score-num">${Number(teamScores.A) || 0}</strong>
                    <div class="tvj-score-steppers">
                      <button type="button" class="tvj-mini-step" data-score-team="A" data-score-delta="100" aria-label="زيادة نقاط الفريق الأول">+100</button>
                      <button type="button" class="tvj-mini-step" data-score-team="A" data-score-delta="-100" aria-label="إنقاص نقاط الفريق الأول">-100</button>
                    </div>
                  </div>
                  <div class="tvj-score-box is-team-b${isBoardTriviaPlaying && Number(st.board.activeTeam) === 2 ? " is-active-turn" : ""}">
                    <span class="tvj-score-name tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames.B || "الفريق الثاني")}</span>${isBoardTriviaPlaying && Number(st.board.activeTeam) === 2 ? tvjIcon("target") : ""}</span>
                    <strong class="tvj-score-num">${Number(teamScores.B) || 0}</strong>
                    <div class="tvj-score-steppers">
                      <button type="button" class="tvj-mini-step" data-score-team="B" data-score-delta="100" aria-label="زيادة نقاط الفريق الثاني">+100</button>
                      <button type="button" class="tvj-mini-step" data-score-team="B" data-score-delta="-100" aria-label="إنقاص نقاط الفريق الثاني">-100</button>
                    </div>
                  </div>
                </section>
                    `
                }

                <!-- لوحة مؤثرات المذيع (للمضيف فقط — Editorial Dark Studio) -->
                ${this._renderHostSoundboardHtml({ isMuted })}

                ${
                  !isPlaying
                    ? `
                      <!-- لوحة اختيار اللعبة والفئة وبدء الجولة -->
                      <section class="tvj-card tvj-launcher-card">
                        <h2 class="tvj-section-title tvj-inline-label">${tvjIcon("gamepad-2")}<span>اختر اللعبة وابدأ الجولة</span></h2>
                        <div class="tvj-game-grid">
                          ${games
                            .map(
                              (g) => `
                            <button
                              type="button"
                              class="tvj-game-pill${this.selectedGameId === g.id ? " is-selected" : ""}"
                              data-select-game="${escapeHtml(g.id)}"
                            >
                              <span class="tvj-game-ico" aria-hidden="true">${tvjGameIcon(g.id, "tvj-game-ico-svg")}</span>
                              <div class="tvj-game-copy">
                                <strong>${escapeHtml(g.name)}</strong>
                                <small>${escapeHtml(g.desc)}</small>
                              </div>
                            </button>
                          `
                            )
                            .join("")}
                        </div>

                        ${
                          isPartySelected
                            ? this._renderPartyGameLauncherExtraHtml(activePlayersCount)
                            : `
                              <div class="tvj-field">
                                <label for="tvj-cat-select" class="tvj-inline-label">${tvjIcon("book-open")}<span>الفئة الرئيسية (${mainGroups.length} مجموعة • ${allSubcats.length} فئة فرعية)</span></label>
                                <div class="tvj-main-groups-bar" role="tablist" aria-label="فلتر المجموعات الرئيسية">
                                  <button
                                    type="button"
                                    class="tvj-main-group-pill${this.selectedCategoryId === "all" ? " is-active" : ""}"
                                    data-pick-main-group="all"
                                  >
                                    ${tvjIcon("sparkles")}<span>الكل (${allSubcats.length})</span>
                                  </button>
                                  ${mainGroups
                                    .map(
                                      (g) => `
                                        <button
                                          type="button"
                                          class="tvj-main-group-pill${this.selectedCategoryId === g.id ? " is-active" : ""}"
                                          data-pick-main-group="${escapeHtml(g.id)}"
                                        >
                                          <span>${escapeHtml(g.label)} (${g.subcategories.length})</span>
                                        </button>
                                      `
                                    )
                                    .join("")}
                                </div>
                                <select id="tvj-cat-select" class="tvj-input tvj-select">
                                  <option value="all"${this.selectedCategoryId === "all" ? " selected" : ""}>عرض كل الفئات الرئيسية (${allSubcats.length} فرعية)</option>
                                  ${mainGroups
                                    .map(
                                      (g) =>
                                        `<option value="${escapeHtml(g.id)}"${this.selectedCategoryId === g.id ? " selected" : ""}>${escapeHtml(g.label)} (${g.subcategories.length} فئات فرعية)</option>`
                                    )
                                    .join("")}
                                </select>
                              </div>

                              ${this._renderSubcategoryPickerHtml({
                                items: visibleSubcats,
                                allItems: allSubcats,
                                selectedIds: this.selectedSubcategoryIds,
                                searchQuery: this.subcatSearchQuery,
                                scope: "quiz",
                                label:
                                  this.selectedGameId === "trivia"
                                    ? "اختر حتى 6 فئات لبناء لوحة التحدي الثقافي (36 سؤالاً)"
                                    : "الفئات الفرعية (اختر واحدة أو أكثر)",
                                mode: this.selectedGameId === "trivia" ? "cards" : "chips",
                                maxSelect: this.selectedGameId === "trivia" ? 6 : 0
                              })}

                              <div class="tvj-field">
                                <span class="tvj-field-label tvj-inline-label">${tvjIcon("timer")}<span>مدة المؤقت</span></span>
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
                                  <label for="tvj-team-a-name" class="tvj-inline-label">${tvjTeamDot("A")}<span>اسم الفريق الأول</span></label>
                                  <input type="text" id="tvj-team-a-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamANameInput)}" />
                                </div>
                                <div class="tvj-field">
                                  <label for="tvj-team-b-name" class="tvj-inline-label">${tvjTeamDot("B")}<span>اسم الفريق الثاني</span></label>
                                  <input type="text" id="tvj-team-b-name" class="tvj-input" maxlength="22" value="${escapeHtml(this.teamBNameInput)}" />
                                </div>
                              </div>
                            `
                        }

                        <button type="button" id="tvj-btn-start-round" class="tvj-btn tvj-btn-primary tvj-btn-lg">
                          ${
                            this.selectedGameId === "audience_challenge"
                              ? `${tvjIcon("mic")}<span>ابدأ «تحدي الجمهور» على التلفزيون</span>`
                              : this.selectedGameId === "charades"
                                ? `${tvjIcon("drama")}<span>ابدأ من غير كلام (بدون تسريب)</span>`
                                : this.selectedGameId === "out_of_loop"
                                  ? `${tvjIcon("detective")}<span>ابدأ مين برا السالفة</span>`
                                  : this.selectedGameId === "mafia"
                                    ? `${tvjIcon("mask")}<span>ابدأ لعبة المافيا</span>`
                                    : this.selectedGameId === "trivia"
                                      ? `${tvjIcon("play")}<span>بدء التحدي الثقافي (${this.selectedSubcategoryIds.length > 0 ? `${Math.min(6, this.selectedSubcategoryIds.length)} فئات` : "6 فئات تلقائية"})</span>`
                                      : `${tvjIcon("play")}<span>بدء الجولة على التلفزيون</span>`
                          }
                        </button>

                        ${this._renderFinalWagerLauncherTriggerBtnHtml()}
                        ${this._renderFinalWagerSetupCardHtml()}

                        <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                          ${isMuted ? `${tvjIcon("volume-x")}<span>صوت التلفزيون مكتوم (اضغط للتشغيل)</span>` : `${tvjIcon("volume-2")}<span>كتم صوت شاشة التلفزيون</span>`}
                        </button>
                      </section>
                    `
                    : isPartyPlaying
                      ? partyPublic.gameType === "final_wager"
                        ? this._renderFinalWagerHostHtml(partyPublic, isMuted)
                        : partyPublic.gameType === "audience_challenge"
                        ? this._renderFeudHostRemoteHtml(
                            partyPublic,
                            sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle().hostPrivate : null,
                            isMuted
                          )
                        : `
                        ${this._renderPartyHostControlsHtml(partyPublic, isMuted)}
                        ${partyPublic.gameType === "out_of_loop" ? this._renderOutOfLoopScoreboardCardHtml(partyPublic, players, { allowEdit: true }) : ""}
                        ${this._renderPartyPlayerStageHtml(partyPublic, this.myPartySecret, players)}
                      `
                      : isBoardTriviaPlaying
                        ? `${this._renderFinalWagerSetupCardHtml()}${this._renderCulturalBoardRemoteHtml(st, buzzer, teamNames, isMuted, remSec, isTimerRunning)}`
                        : `${this._renderFinalWagerSetupCardHtml()}
                      <!-- بطاقة تقييم صاحب الجرس (تظهر فوراً عند فوز أحد اللاعبين بالجرس) -->
                      ${
                        hasWinner
                          ? `
                            <section class="tvj-card tvj-buzzer-judge-card is-team-${buzzer.winnerTeam === "B" ? "b" : "a"}" role="alert">
                              <div class="tvj-judge-header">
                                <span class="tvj-judge-bell" aria-hidden="true">${tvjIcon("bell", "tvj-judge-bell-svg")}</span>
                                <div>
                                  <div class="tvj-judge-eyebrow">صاحب أسرع جرس!</div>
                                  <strong class="tvj-judge-winner">${escapeHtml(buzzer.winnerName || "لاعب")}</strong>
                                  <span class="tvj-judge-team">
                                    ${tvjTeamDot(buzzer.winnerTeam)} ${escapeHtml(buzzer.winnerTeam === "B" ? teamNames.B : teamNames.A)}
                                    ${reactionMs ? ` • ${tvjIcon("timer")} ${reactionMs}ms` : ""}
                                  </span>
                                </div>
                              </div>
                              <div class="tvj-judge-actions">
                                <button type="button" id="tvj-btn-judge-correct" class="tvj-btn tvj-btn-success tvj-btn-lg">
                                  ${tvjIcon("check-circle")}<span>إجابة صحيحة (+${Number(st.questionPoints) || 200})</span>
                                </button>
                                <button type="button" id="tvj-btn-judge-wrong" class="tvj-btn tvj-btn-danger tvj-btn-lg">
                                  ${tvjIcon("x-circle")}<span>إجابة خاطئة (إعادة فتح الجرس)</span>
                                </button>
                              </div>
                            </section>
                          `
                          : ""
                      }

                      <!-- معاينة السؤال والإجابة السرية للمُقدّم -->
                      ${(() => {
                        const quickMem = this._getMemoryPreviewInfo(st);
                        const quickVis = this._getSanitizedVisualQuestion(st);
                        const quickHint = quickVis.mergedHint || st.hintText || "";
                        return `
                      <section class="tvj-card tvj-host-q-card">
                        <div class="tvj-q-meta-row">
                          <span class="tvj-pill">${tvjIcon("target")}<span>${escapeHtml(st.categoryName || "")}</span></span>
                          <span class="tvj-pill is-gold">السؤال ${(Number(st.questionIndex) || 0) + 1} • ${Number(st.questionPoints) || 200} نقطة</span>
                          <button type="button" class="qrep-trigger-btn is-compact" data-tvj-report-q="trivia" title="تبليغ عن خطأ بالسؤال">${tvjIcon("flag")}<span>تبليغ عن خطأ</span></button>
                        </div>
                        ${
                          quickMem.isMemPreview
                            ? `
                              <div class="tvj-memory-wait-card">
                                <p class="tvj-memory-wait-title">${tvjIcon("eye")} ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة (<strong id="tvj-mem-preview-secs">${quickMem.remSec}</strong> ث)</p>
                                <button type="button" id="tvj-btn-skip-memory-preview" class="tvj-btn tvj-btn-secondary tvj-btn-compact">
                                  ${tvjIcon("skip-forward")}<span>أنا جاهز / تخطي المعاينة</span>
                                </button>
                              </div>
                            `
                            : `
                              ${quickMem.isMemQuestion ? `<div class="tvj-alert is-info">${tvjIcon("brain")}<span>انتهى وقت المعاينة — أجب من ذاكرتك</span></div>` : ""}
                              <p class="tvj-q-text">${escapeHtml(quickVis.cleanQuestion || st.questionText || "")}</p>
                            `
                        }
                        <div class="tvj-host-secret-box">
                          <div class="tvj-secret-row">
                            <span class="tvj-secret-label tvj-inline-label">${tvjIcon("lock")}<span>الإجابة (للمُقدّم فقط):</span></span>
                            <strong class="tvj-secret-answer">${escapeHtml(st.answerText || "—")}</strong>
                          </div>
                          ${
                            quickHint
                              ? `<div class="tvj-secret-row is-hint">
                                  <span class="tvj-secret-label tvj-inline-label">${tvjIcon("lightbulb")}<span>التلميح:</span></span>
                                  <span>${escapeHtml(quickHint)}</span>
                                </div>`
                              : ""
                          }
                        </div>
                      </section>

                      <!-- أزرار التحكم بالسؤال -->
                      <section class="tvj-card tvj-controls-card">
                        <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("sliders")}<span>التحكم بالسؤال</span></h3>
                        <div class="tvj-ctrl-grid-2">
                          <button type="button" id="tvj-btn-toggle-hint" class="tvj-btn ${st.showHint ? "tvj-btn-amber" : "tvj-btn-secondary"}" ${quickMem.isMemPreview ? "disabled" : ""}>
                            ${st.showHint ? `${tvjIcon("eye-off")}<span>إخفاء التلميح</span>` : `${tvjIcon("lightbulb")}<span>كشف التلميح</span>`}
                          </button>
                          <button type="button" id="tvj-btn-toggle-answer" class="tvj-btn ${st.showAnswer ? "tvj-btn-success" : "tvj-btn-secondary"}" ${quickMem.isMemPreview ? "disabled" : ""}>
                            ${st.showAnswer ? `${tvjIcon("eye-off")}<span>إخفاء الإجابة</span>` : `${tvjIcon("check-circle")}<span>إظهار الإجابة</span>`}
                          </button>
                          <button type="button" id="tvj-btn-next-q" class="tvj-btn tvj-btn-primary">
                            ${tvjIcon("skip-forward")}<span>السؤال التالي</span>
                          </button>
                          <button type="button" id="tvj-btn-skip-q" class="tvj-btn tvj-btn-secondary">
                            ${tvjIcon("fast-forward")}<span>تخطي السؤال</span>
                          </button>
                        </div>
                      </section>

                      <!-- التحكم بالجرس وصوت التلفزيون -->
                      <section class="tvj-card tvj-controls-card">
                        <div class="tvj-section-head-inline">
                          <h3 class="tvj-section-subtitle tvj-inline-label">${tvjIcon("bell")}<span>الجرس والصوت</span></h3>
                          ${
                            blockedCount > 0
                              ? `<span class="tvj-pill is-danger-soft">${tvjIcon("ban")}<span>مستبعدون بهذا السؤال: ${blockedCount}</span></span>`
                              : ""
                          }
                        </div>
                        <div class="tvj-ctrl-grid-2">
                          <button
                            type="button"
                            id="tvj-btn-toggle-buzzer"
                            class="tvj-btn ${buzzer.open && !buzzer.locked ? "tvj-btn-danger" : "tvj-btn-success"}"
                            ${quickMem.isMemPreview ? "disabled" : ""}
                          >
                            ${quickMem.isMemPreview ? `${tvjIcon("eye")}<span>الجرس مقفل أثناء المعاينة</span>` : buzzer.open && !buzzer.locked ? `${tvjIcon("lock")}<span>إغلاق الجرس</span>` : `${tvjIcon("bell")}<span>فتح الجرس للاعبين</span>`}
                          </button>
                          <button type="button" id="tvj-btn-mute-tv" class="tvj-btn ${isMuted ? "tvj-btn-warn" : "tvj-btn-secondary"}">
                            ${isMuted ? `${tvjIcon("volume-x")}<span>التلفزيون مكتوم</span>` : `${tvjIcon("volume-2")}<span>كتم التلفزيون</span>`}
                          </button>
                        </div>
                      </section>

                      <!-- التحكم بالمؤقت المتزامن -->
                      <section class="tvj-card tvj-controls-card">
                        <div class="tvj-timer-head">
                          <h3 class="tvj-section-subtitle tvj-inline-label">${quickMem.isMemPreview ? `${tvjIcon("eye")}<span>عدّاد معاينة المشهد</span>` : `${tvjIcon("timer")}<span>المؤقت المتزامن</span>`}</h3>
                          <strong id="tvj-timer-clock" class="tvj-timer-readout${remSec > 0 && remSec <= (quickMem.isMemPreview ? 3 : 8) ? " is-urgent" : ""}">${formatClock(remSec)}</strong>
                        </div>
                        <div class="tvj-ctrl-grid-3">
                          <button type="button" id="tvj-btn-timer-toggle" class="tvj-btn ${isTimerRunning ? "tvj-btn-amber" : "tvj-btn-primary"}" ${quickMem.isMemPreview ? "disabled" : ""}>
                            ${isTimerRunning ? `${tvjIcon("pause")}<span>إيقاف مؤقت</span>` : `${tvjIcon("play")}<span>تشغيل</span>`}
                          </button>
                          <button type="button" id="tvj-btn-timer-reset" class="tvj-btn tvj-btn-secondary" ${quickMem.isMemPreview ? "disabled" : ""}>
                            ${tvjIcon("rotate-ccw")}<span>إعادة التوقيت</span>
                          </button>
                          <button type="button" id="tvj-btn-end-round" class="tvj-btn tvj-btn-danger-ghost">
                            ${tvjIcon("trophy")}<span>إنهاء وإعلان النتائج</span>
                          </button>
                        </div>
                        ${this._renderFinalWagerLauncherTriggerBtnHtml()}
                      </section>
                        `;
                      })()}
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
      const myTitle = tvjSanitizeTitle(this.playerTitle);
      const myTitleMeta = tvjGetTitleMeta(myTitle);
      return `
        <section class="tvj-card tvj-roster-card">
          <div class="tvj-roster-head-row">
            <h2 class="tvj-section-title tvj-inline-label">${tvjIcon("users")}<span>اللاعبون في الغرفة (${players.length})</span></h2>
            <button
              type="button"
              class="tvj-btn tvj-btn-ghost tvj-btn-compact tvj-live-title-toggle"
              data-toggle-live-title="1"
              aria-expanded="${this.liveTitlePickerOpen ? "true" : "false"}"
            >
              ${tvjIcon("award")}
              <span>${this.liveTitlePickerOpen ? "إغلاق الألقاب" : myTitle ? "تغيير اللقب" : "اختر لقباً"}</span>
            </button>
          </div>
          ${
            this.liveTitlePickerOpen
              ? `
                <div class="tvj-live-title-drawer" role="region" aria-label="تغيير لقبك مباشرة">
                  <div class="tvj-live-title-head">
                    <span class="tvj-inline-label">${tvjIcon("sparkles")}<span>لقبك الحالي على التلفزيون:</span></span>
                    <span class="tvj-title-preview-pill${myTitle ? (myTitleMeta.isEarned ? " is-earned" : "") : " is-empty"}">
                      ${myTitle ? `${tvjIcon(myTitleMeta.icon || "award", "tvj-title-chip-ico")}<span>${escapeHtml(myTitle)}</span>` : "<span>بدون لقب</span>"}
                    </span>
                  </div>
                  <div class="tvj-title-picker" role="radiogroup" aria-label="اختيار لقب جديد">
                    ${this._renderTitleChipsHtml({ selectedTitle: myTitle, dataAttr: "data-live-pick-title", disabled: this.titleUpdateBusy })}
                  </div>
                </div>
              `
              : ""
          }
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
                      const pTitle = tvjSanitizeTitle(p.title || "");
                      const pTitleMeta = tvjGetTitleMeta(pTitle);
                      const tLabelHtml = isAud
                        ? `${tvjIcon("eye")}<span>جمهور (تفاعل فقط)</span>`
                        : `${tvjTeamDot(p.team)}<span>${escapeHtml(p.team === "B" ? teamNames.B : teamNames.A)}</span>`;
                      return `
                        <div class="tvj-player-row${p.isHost ? " is-host-row" : ""}${isAud ? " is-audience-row" : ""}${!isOnline ? " is-offline" : ""}">
                          <div class="tvj-player-info">
                            <span class="tvj-online-dot ${isOnline ? "is-on" : "is-off"}" aria-label="${isOnline ? "متصل" : "غير متصل"}"></span>
                            <div class="tvj-player-text">
                              <strong>${escapeHtml(p.name)}${isSelf ? " (أنت)" : ""}</strong>
                              <span class="tvj-player-meta">
                                ${pTitle ? `<span class="tvj-meta-chip is-title${pTitleMeta.isEarned ? " is-earned" : ""}">${tvjIcon(pTitleMeta.icon || "award")}<span>${escapeHtml(pTitle)}</span></span>` : ""}
                                <span class="tvj-meta-chip">${tLabelHtml}</span>
                                ${p.isHost ? `<span class="tvj-meta-chip is-host">${tvjIcon("crown")}<span>المُقدّم</span></span>` : ""}
                                ${isBlocked ? `<span class="tvj-meta-chip is-blocked">${tvjIcon("ban")}<span>محظور بهذا السؤال</span></span>` : ""}
                                ${!isOnline ? `<span class="tvj-meta-chip is-offline">غير متصل</span>` : ""}
                              </span>
                            </div>
                          </div>
                          ${
                            canTransfer && !p.isHost && !isAud && isOnline
                              ? `<button type="button" class="tvj-btn tvj-btn-gold tvj-btn-compact" data-transfer-host="${escapeHtml(p.id)}">
                                  ${tvjIcon("crown")}<span>نقل التقديم</span>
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
      const partyPublic = this.room && this.room.partyGame && this.room.partyGame.public;
      const isPartyPlaying = Boolean(isPlaying && partyPublic && partyPublic.gameType);
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const playerMem = this._getMemoryPreviewInfo(st);
      const playerVis = this._getSanitizedVisualQuestion(st);
      const playerEffHint = playerVis.mergedHint || st.hintText || "";
      const remSec = this._computeRemainingSec(timer);

      const isBlocked = Boolean(buzzer.blockedPlayerIds && buzzer.blockedPlayerIds[this.playerId]);
      const isWinner = Boolean(buzzer.locked && buzzer.winnerId === this.playerId);
      const someoneElseWon = Boolean(buzzer.locked && buzzer.winnerId && buzzer.winnerId !== this.playerId);
      const canBuzz = Boolean(isPlaying && !playerMem.isMemPreview && buzzer.open && !buzzer.locked && !isBlocked && !this.buzzBusy);

      let buzzerStateClass = "is-closed";
      let buzzerIcon = playerMem.isMemPreview ? tvjIcon("eye", "tvj-buzzer-svg") : tvjIcon("lock", "tvj-buzzer-svg");
      let buzzerMainText = playerMem.isMemPreview ? "ركّز في الصورة الآن" : "الجرس مغلق حالياً";
      let buzzerSubText = playerMem.isMemPreview
        ? "سيظهر السؤال ويُفتح الجرس بعد انتهاء وقت المعاينة"
        : isPlaying
          ? "انتظر فتح الجرس من المُقدّم"
          : "بانتظار بدء الجولة من المُقدّم...";

      if (isWinner) {
        buzzerStateClass = `is-won${this._winFlashActive ? " is-flash" : ""}`;
        buzzerIcon = tvjIcon("trophy", "tvj-buzzer-svg");
        buzzerMainText = "أنت الأسرع!";
        buzzerSubText = "أجب الآن بصوت واضح على السؤال!";
      } else if (someoneElseWon) {
        buzzerStateClass = "is-lost";
        buzzerIcon = tvjIcon("zap", "tvj-buzzer-svg");
        buzzerMainText = `سبقك ${buzzer.winnerName || "لاعب آخر"}!`;
        buzzerSubText = "تم قفل الجرس — استعد للسؤال التالي أو إعادة الفتح";
      } else if (isBlocked) {
        buzzerStateClass = "is-blocked";
        buzzerIcon = tvjIcon("ban", "tvj-buzzer-svg");
        buzzerMainText = "تم استبعادك من هذا السؤال";
        buzzerSubText = "انتظر السؤال التالي للعودة إلى المنافسة";
      } else if (canBuzz) {
        buzzerStateClass = "is-open";
        buzzerIcon = tvjIcon("bell", "tvj-buzzer-svg");
        buzzerMainText = "اضغط الجرس الآن!";
        buzzerSubText = "أول ضغطة تسجل فورياً بتوقيت السيرفر";
      }

      return `
        <div class="tvj-shell tvj-player-shell${this._winFlashActive ? " is-win-screen-flash" : ""}">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">${tvjIcon("tv")}<strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-team-${this.playerTeam === "B" ? "b" : "a"}">
                ${tvjTeamDot(this.playerTeam)}<span>${escapeHtml(this.playerName)}</span>
              </span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${tvjConnMarkup(this.connected)}
              </span>
            </div>
            <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
              ${tvjIcon("log-out")}<span>خروج</span>
            </button>
          </header>

          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${tvjIcon("check-circle")}<span>${escapeHtml(this.statusBanner)}</span></div>`
              : ""
          }

          ${
            isPartyPlaying || (partyPublic && partyPublic.gameType === "out_of_loop")
              ? partyPublic && partyPublic.gameType === "out_of_loop" && isPlaying
                ? this._renderOutOfLoopScoreboardCardHtml(partyPublic, players, { allowEdit: false })
                : ""
              : `
          <!-- شريط النقاط والمؤقت -->
          <section class="tvj-card tvj-player-scores">
            <div class="tvj-pscore is-team-a">
              <span class="tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames.A || "الفريق الأول")}</span></span>
              <strong>${Number(teamScores.A) || 0}</strong>
            </div>
            <div class="tvj-pscore-clock">
              <span aria-hidden="true">${tvjIcon("timer")}</span>
              <strong id="tvj-timer-clock" class="${remSec > 0 && remSec <= 8 ? "is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <div class="tvj-pscore is-team-b">
              <span class="tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames.B || "الفريق الثاني")}</span></span>
              <strong>${Number(teamScores.B) || 0}</strong>
            </div>
          </section>

          ${
            isPlaying && st.activeGame === "trivia" && st.board && st.board.view === "board"
              ? `
                <section class="tvj-card tvj-wait-card">
                  <div class="tvj-wait-ico" aria-hidden="true">${tvjIcon("target", "tvj-wait-svg")}</div>
                  <h2>لوحة التحدي الثقافي على التلفزيون</h2>
                  <p>الدور الآن لـ <strong>${Number(st.board.activeTeam) === 2 ? escapeHtml(teamNames.B || "الفريق الثاني") : escapeHtml(teamNames.A || "الفريق الأول")}</strong> لاختيار خانة من اللوحة (متبقي ${Number(st.board.remainingTiles) || 0} / ${Number(st.board.totalTiles) || 36})</p>
                </section>
              `
              : isPlaying && (st.questionText || playerMem.isMemPreview)
              ? `
                <section class="tvj-card tvj-player-q-card">
                  <div class="tvj-q-meta-row">
                    <span class="tvj-pill">${tvjIcon("target")}<span>${escapeHtml(st.categoryName || "")}</span></span>
                    <span class="tvj-pill is-gold">${Number(st.questionPoints) || 200} نقطة</span>
                    <button type="button" class="qrep-trigger-btn is-compact" data-tvj-report-q="player" title="تبليغ عن خطأ بالسؤال">${tvjIcon("flag")}<span>تبليغ عن خطأ</span></button>
                  </div>
                  ${
                    playerMem.isMemPreview
                      ? `<div class="tvj-memory-wait-card">
                           <p class="tvj-memory-wait-title">${tvjIcon("eye")} ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة (<strong id="tvj-mem-preview-secs">${playerMem.remSec}</strong> ث)</p>
                         </div>`
                      : `
                        ${playerMem.isMemQuestion ? `<div class="tvj-alert is-info">${tvjIcon("brain")}<span>انتهى وقت المعاينة — أجب من ذاكرتك</span></div>` : ""}
                        <p class="tvj-q-text">${escapeHtml(playerVis.cleanQuestion || st.questionText || "")}</p>
                        ${
                          st.showHint && playerEffHint
                            ? `<div class="tvj-reveal-chip is-hint">${tvjIcon("lightbulb")}<span>تلميح: ${escapeHtml(playerEffHint)}</span></div>`
                            : ""
                        }
                        ${
                          st.showAnswer && st.answerText
                            ? `<div class="tvj-reveal-chip is-answer">${tvjIcon("check-circle")}<span>الإجابة: ${escapeHtml(st.answerText)}</span></div>`
                            : ""
                        }
                      `
                  }
                </section>
              `
              : `
                <section class="tvj-card tvj-wait-card">
                  <div class="tvj-wait-ico" aria-hidden="true">${tvjIcon(meta.status === "ended" ? "trophy" : "tv", "tvj-wait-svg")}</div>
                  <h2>${meta.status === "ended" ? "انتهت الجولة!" : "أنت متصل بشاشة التلفزيون"}</h2>
                  <p>${meta.status === "ended" ? "بانتظار بدء جولة جديدة من المُقدّم..." : "بانتظار المُقدّم لاختيار اللعبة وبدء الجولة..."}</p>
                  ${
                    this.playerTitle
                      ? (() => {
                          const tm = tvjGetTitleMeta(this.playerTitle);
                          return `<div class="tvj-wait-title-row"><span class="tvj-title-preview-pill${tm.isEarned ? " is-earned" : ""}">${tvjIcon(tm.icon || "award", "tvj-title-chip-ico")}<span>${escapeHtml(this.playerTitle)}</span></span></div>`;
                        })()
                      : ""
                  }
                </section>
              `
          }
              `
          }

          ${
            meta.status === "ended"
              ? this._renderRecapSectionHtml({ isHost: false })
              : isPartyPlaying
                ? partyPublic.gameType === "final_wager"
                  ? this._renderFinalWagerPlayerHtml(partyPublic)
                  : this._renderPartyPlayerStageHtml(partyPublic, this.myPartySecret, players)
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
                    <span class="tvj-buzzer-ico" aria-hidden="true">${buzzerIcon}</span>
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
      const partyPublic = this.room && this.room.partyGame && this.room.partyGame.public;
      const isPartyPlaying = Boolean(isPlaying && partyPublic && partyPublic.gameType);
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const remSec = this._computeRemainingSec(timer);
      const audienceCount = players.filter((p) => p.role === "audience" && p.online !== false).length;

      return `
        <div class="tvj-shell tvj-audience-shell">
          <header class="tvj-topbar tvj-sticky-bar">
            <div class="tvj-room-badges">
              <span class="tvj-code-pill">${tvjIcon("tv")}<strong>${escapeHtml(this.roomCode)}</strong></span>
              <span class="tvj-role-pill is-audience">${tvjIcon("eye")}<span>جمهور • ${escapeHtml(this.playerName)}</span></span>
              <span id="tvj-conn-pill" class="tvj-conn-pill ${this.connected ? "is-on" : "is-off"}">
                ${tvjConnMarkup(this.connected)}
              </span>
            </div>
            <button type="button" id="tvj-btn-leave" class="tvj-btn tvj-btn-danger-ghost tvj-btn-compact">
              ${tvjIcon("log-out")}<span>خروج</span>
            </button>
          </header>

          ${
            this.statusBanner
              ? `<div class="tvj-alert is-success" role="status">${tvjIcon("check-circle")}<span>${escapeHtml(this.statusBanner)}</span></div>`
              : ""
          }

          ${
            partyPublic && partyPublic.gameType === "out_of_loop"
              ? this._renderOutOfLoopScoreboardCardHtml(partyPublic, players, { allowEdit: false })
              : `
          <!-- شريط النقاط والمؤقت -->
          <section class="tvj-card tvj-player-scores">
            <div class="tvj-pscore is-team-a">
              <span class="tvj-inline-label">${tvjTeamDot("A")}<span>${escapeHtml(teamNames.A || "الفريق الأول")}</span></span>
              <strong>${Number(teamScores.A) || 0}</strong>
            </div>
            <div class="tvj-pscore-clock">
              <span aria-hidden="true">${tvjIcon("timer")}</span>
              <strong id="tvj-timer-clock" class="${remSec > 0 && remSec <= 8 ? "is-urgent" : ""}">${formatClock(remSec)}</strong>
            </div>
            <div class="tvj-pscore is-team-b">
              <span class="tvj-inline-label">${tvjTeamDot("B")}<span>${escapeHtml(teamNames.B || "الفريق الثاني")}</span></span>
              <strong>${Number(teamScores.B) || 0}</strong>
            </div>
          </section>
              `
          }

          <div class="tvj-audience-badge-bar">
            <span class="tvj-inline-label" style="justify-content:center;">${tvjIcon("users")}<span>أنت تشاهد في وضع الجمهور (${audienceCount} مشاهد) — تفاعل وشجّع الفرق</span></span>
          </div>

          ${
            meta.status === "ended"
              ? this._renderRecapSectionHtml({ isHost: false })
              : isPlaying && this.room && this.room.partyGame && this.room.partyGame.public && this.room.partyGame.public.gameType
                ? (() => {
                    const pub = this.room.partyGame.public;
                    if (pub.gameType === "final_wager") {
                      return this._renderFinalWagerAudienceHtml(pub);
                    }
                    if (pub.gameType === "audience_challenge") {
                      return this._renderFeudPublicBoardForMobileHtml(pub, { isAudience: true });
                    }
                    const rb = pub.revealBanner || null;
                    const pair = pub.turnPair || null;
                    return `
                      <section class="tvj-card tvj-player-q-card">
                        <div class="tvj-q-meta-row">
                          <span class="tvj-pill">${tvjGameIcon(pub.gameType)}<span>${escapeHtml(pub.gameType === "charades" ? "من غير كلام" : pub.gameType === "mafia" ? "لعبة المافيا" : "مين برا السالفة")}</span></span>
                          <span class="tvj-pill is-gold">${escapeHtml(pub.categoryName || "")}</span>
                        </div>
                        ${
                          pub.gameType === "charades"
                            ? rb
                              ? `<p class="tvj-q-text">${escapeHtml(rb.title || "")}</p>
                                 <p class="tvj-subtitle">${escapeHtml(rb.subtitle || "")}</p>`
                              : `<p class="tvj-q-text">الممثّل الآن: ${escapeHtml(pub.actorName || "لاعب")}</p>
                                 <p class="tvj-subtitle">${escapeHtml(pub.wordCountHint || "")} • الكلمة مخفية عن الشاشة والجمهور</p>`
                            : rb
                              ? `<p class="tvj-q-text">${escapeHtml(rb.title || "")}</p>
                                 <p class="tvj-subtitle">${escapeHtml(rb.subtitle || "")}</p>`
                              : pair && pub.phase === "discussion"
                                ? `<p class="tvj-q-text">${escapeHtml(pair.askerName)} يسأل ${escapeHtml(pair.targetName)}</p>`
                                : `<p class="tvj-q-text">${
                                    pub.phase === "night"
                                      ? escapeHtml(pub.narratorCaption || "المدينة نائمة الآن... استعد للفجر")
                                      : "تابع مجريات الجولة على التلفزيون وأرسل تفاعلاتك الحية"
                                  }</p>`
                        }
                        ${
                          pub.silencedPlayerName
                            ? `<div class="tvj-alert is-warn">${tvjIcon("mic-off")}<span>مُسكّت هذه الجولة: <strong>${escapeHtml(pub.silencedPlayerName)}</strong></span></div>`
                            : ""
                        }
                      </section>
                    `;
                  })()
                : isPlaying && (st.questionText || this._getMemoryPreviewInfo(st).isMemPreview)
                ? (() => {
                    const audMem = this._getMemoryPreviewInfo(st);
                    const audVis = this._getSanitizedVisualQuestion(st);
                    const audHint = audVis.mergedHint || st.hintText || "";
                    return `
                  <section class="tvj-card tvj-player-q-card">
                    <div class="tvj-q-meta-row">
                      <span class="tvj-pill">${tvjIcon("target")}<span>${escapeHtml(st.categoryName || "")}</span></span>
                      <span class="tvj-pill is-gold">${Number(st.questionPoints) || 200} نقطة</span>
                    </div>
                    ${
                      audMem.isMemPreview
                        ? `<div class="tvj-memory-wait-card">
                             <p class="tvj-memory-wait-title">${tvjIcon("eye")} ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة (<strong id="tvj-mem-preview-secs">${audMem.remSec}</strong> ث)</p>
                           </div>`
                        : `
                          ${audMem.isMemQuestion ? `<div class="tvj-alert is-info">${tvjIcon("brain")}<span>انتهى وقت المعاينة — أجب من ذاكرتك</span></div>` : ""}
                          <p class="tvj-q-text">${escapeHtml(audVis.cleanQuestion || st.questionText || "")}</p>
                          ${
                            buzzer.locked && buzzer.winnerName
                              ? `<div class="tvj-reveal-chip is-buzz-info">${tvjIcon("bell")}<span>صاحب الجرس الآن: <strong>${escapeHtml(buzzer.winnerName)}</strong></span></div>`
                              : ""
                          }
                          ${
                            st.showHint && audHint
                              ? `<div class="tvj-reveal-chip is-hint">${tvjIcon("lightbulb")}<span>تلميح: ${escapeHtml(audHint)}</span></div>`
                              : ""
                          }
                          ${
                            st.showAnswer && st.answerText
                              ? `<div class="tvj-reveal-chip is-answer">${tvjIcon("check-circle")}<span>الإجابة: ${escapeHtml(st.answerText)}</span></div>`
                              : ""
                          }
                        `
                    }
                  </section>
                    `;
                  })()
                : `
                  <section class="tvj-card tvj-wait-card">
                    <div class="tvj-wait-ico" aria-hidden="true">${tvjIcon("eye", "tvj-wait-svg")}</div>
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

      const hostId = this.room && this.room.meta ? this.room.meta.hostId : "";
      const isHost = Boolean(this.joined && this.playerRole !== "audience" && hostId && hostId === this.playerId);
      const partyPublic = this.room && this.room.partyGame && this.room.partyGame.public;
      const isPlayingFeudHost = Boolean(
        isHost &&
          this.room &&
          this.room.meta &&
          this.room.meta.status === "playing" &&
          partyPublic &&
          partyPublic.gameType === "audience_challenge"
      );

      // حماية Focus للمُقدّم في «تحدي الجمهور» (تحديث #tv-fm-timer-val فقط عند تغيّر timeLeft دون إعادة رسم innerHTML)
      if (isPlayingFeudHost) {
        const sync = window.TaaleelahTvRoomSync;
        const hostPriv = sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle().hostPrivate : null;
        const nextStructKey = this._computeFeudHostStructuralKey(partyPublic, hostPriv, this.room && this.room.buzzer);
        if (!force && nextStructKey && nextStructKey === this._feudHostStructKey && document.getElementById("tvj-feud-host-stage")) {
          const fm = (hostPriv && hostPriv.fastMoneyPrivate) || partyPublic.fastMoneyPublic;
          const timerEl = document.getElementById("tv-fm-timer-val");
          if (fm && timerEl) {
            const t = Number(fm.timeLeft) || 0;
            timerEl.textContent = String(t);
            timerEl.classList.toggle("is-urgent", t > 0 && t <= 5);
          }
          const connPill = document.getElementById("tvj-conn-pill");
          if (connPill) {
            connPill.className = `tvj-conn-pill ${this.connected ? "is-on" : "is-off"}`;
            connPill.innerHTML = tvjConnMarkup(this.connected);
          }
          return;
        }
        this._feudHostStructKey = nextStructKey;
      } else {
        this._feudHostStructKey = "";
      }

      // حماية Focus لحقل الرهان والإجابة السرية على جوال اللاعب أثناء الكتابة
      const isPlayingFinalWagerPlayer = Boolean(
        !isHost &&
          this.joined &&
          this.playerRole !== "audience" &&
          this.room &&
          this.room.meta &&
          this.room.meta.status === "playing" &&
          partyPublic &&
          partyPublic.gameType === "final_wager"
      );
      if (isPlayingFinalWagerPlayer && !force) {
        const activeEl = document.activeElement;
        const isTypingFw = Boolean(
          activeEl && (activeEl.id === "tvj-fw-wager-input" || activeEl.id === "tvj-fw-answer-input")
        );
        const stFw = this._getFinalWagerTeamStatus(partyPublic);
        const myTeamKey = this.playerTeam === "B" ? "B" : "A";
        const myLocked = Boolean((this._fwMyWager && this._fwMyWager.roundId === partyPublic.roundId) || stFw.locked[myTeamKey]);
        const myAnsLocked = Boolean((this._fwMyAnswer && this._fwMyAnswer.roundId === partyPublic.roundId) || stFw.answered[myTeamKey]);
        const nextFwKey = `${partyPublic.roundId}|${partyPublic.stage}|${myLocked}|${myAnsLocked}`;
        if (isTypingFw && nextFwKey === this._fwPlayerStructKey) {
          return;
        }
        this._fwPlayerStructKey = nextFwKey;
      } else {
        this._fwPlayerStructKey = "";
      }

      let html = "";
      if (!this.joined) {
        html = this._renderJoinFormHtml();
      } else if (this.playerRole === "audience") {
        html = this._renderAudienceViewHtml();
      } else {
        html = isHost ? this._renderHostControllerHtml() : this._renderPlayerBuzzerHtml();
      }

      if (!force && this.secretPeeking && document.getElementById("tvj-secret-front-slot")) {
        this._pendingRenderAfterPeek = true;
        return;
      }

      if (!force && html === this._lastRenderKey) return;
      const roomStatus = (this.room && this.room.meta && this.room.meta.status) || "lobby";
      const renderPhaseKey = !this.joined
        ? "join"
        : this.playerRole === "audience"
          ? `audience:${roomStatus}:${(partyPublic && (partyPublic.stage || partyPublic.phase)) || ""}`
          : partyPublic
            ? `${partyPublic.gameType || "party"}:${partyPublic.stage || partyPublic.phase || "lobby"}`
            : `${isHost ? "host" : "player"}:${roomStatus}:${this.selectedGameId || ""}`;
      const prevRootScrollTop = this.root.scrollTop || 0;
      const prevWindowScrollY = window.scrollY || window.pageYOffset || 0;
      const samePhase = this._lastRenderedPhase === renderPhaseKey;

      this._lastRenderKey = html;
      this.root.innerHTML = html;
      this._bindEvents();
      this._wirePartyArtFallbacks(this.root);

      const targetRootScrollTop = samePhase ? prevRootScrollTop : 0;
      const targetWindowScrollY = samePhase ? prevWindowScrollY : 0;
      this.root.scrollTop = targetRootScrollTop;
      if (typeof window.scrollTo === "function") {
        window.scrollTo(0, targetWindowScrollY);
      }
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          if (this.root) this.root.scrollTop = targetRootScrollTop;
          if (typeof window.scrollTo === "function") {
            window.scrollTo(0, targetWindowScrollY);
          }
        });
      }
      this._lastRenderedPhase = renderPhaseKey;
    }

    _bindPeekReleaseListeners() {
      this._unbindPeekReleaseListeners();
      this._boundReleasePeek = () => {
        this._unbindPeekReleaseListeners();
        if (!this.secretPeeking) return;
        this.secretPeeking = false;
        const shieldBtn = document.getElementById("tvj-secret-shield");
        const frontSlot = document.getElementById("tvj-secret-front-slot");
        if (shieldBtn && frontSlot) {
          // Zero-Leak: إزالة الصورة السرية والنص السري والألوان المميّزة فوراً من الـ DOM وإعادة قلب البطاقة للوجه الخلفي
          shieldBtn.classList.remove("is-peeking");
          shieldBtn.setAttribute("aria-pressed", "false");
          shieldBtn.style.removeProperty("--card-accent");
          shieldBtn.style.removeProperty("--card-glow");
          frontSlot.innerHTML = "";
          if (this._pendingRenderAfterPeek) {
            this._pendingRenderAfterPeek = false;
            if (this._peekReleaseTimer) clearTimeout(this._peekReleaseTimer);
            this._peekReleaseTimer = setTimeout(() => {
              this._peekReleaseTimer = null;
              if (!this.secretPeeking) this._render(true);
            }, 430);
          }
        } else {
          this._render(true);
        }
      };
      window.addEventListener("pointerup", this._boundReleasePeek, { passive: true });
      window.addEventListener("pointercancel", this._boundReleasePeek, { passive: true });
      window.addEventListener("touchend", this._boundReleasePeek, { passive: true });
      window.addEventListener("mouseup", this._boundReleasePeek, { passive: true });
      window.addEventListener("keyup", this._boundReleasePeek, { passive: true });
      window.addEventListener("blur", this._boundReleasePeek, { passive: true });
    }

    _unbindPeekReleaseListeners() {
      if (this._peekReleaseTimer) {
        clearTimeout(this._peekReleaseTimer);
        this._peekReleaseTimer = null;
      }
      if (!this._boundReleasePeek) return;
      window.removeEventListener("pointerup", this._boundReleasePeek);
      window.removeEventListener("pointercancel", this._boundReleasePeek);
      window.removeEventListener("touchend", this._boundReleasePeek);
      window.removeEventListener("mouseup", this._boundReleasePeek);
      window.removeEventListener("keyup", this._boundReleasePeek);
      window.removeEventListener("blur", this._boundReleasePeek);
      this._boundReleasePeek = null;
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
        const extractPastedCode = (rawText) => {
          const text = String(rawText || "").trim();
          if (!text) return "";
          const paramMatch = text.match(/[?&](?:join|room)=([A-Za-z0-9]+)/i);
          if (paramMatch && paramMatch[1]) {
            return sync.normalizeRoomCode(paramMatch[1]);
          }
          return sync.normalizeRoomCode(text);
        };
        codeInp.addEventListener("input", () => {
          const norm = sync.normalizeRoomCode(codeInp.value);
          if (codeInp.value !== norm) codeInp.value = norm;
          this.formCode = norm;
        });
        codeInp.addEventListener("paste", (e) => {
          const raw = (e.clipboardData && e.clipboardData.getData("text")) || "";
          const extracted = extractPastedCode(raw);
          if (!extracted) return;
          e.preventDefault();
          codeInp.value = extracted;
          this.formCode = extracted;
          if (extracted.length === 4) {
            const nameEl = document.getElementById("tvj-name-input");
            if (nameEl && !String(nameEl.value || "").trim()) {
              nameEl.focus();
            }
          }
        });
      }

      const nameInp = document.getElementById("tvj-name-input");
      if (nameInp) {
        nameInp.addEventListener("input", () => {
          this.formName = nameInp.value;
        });
      }

      this.root.querySelectorAll("[data-pick-title]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = tvjSanitizeTitle(btn.dataset.pickTitle || "");
          this.formTitle = picked;
          const pickedMeta = tvjGetTitleMeta(picked);
          this.root.querySelectorAll("[data-pick-title]").forEach((b) => {
            const isAct = b === btn;
            b.classList.toggle("is-selected", isAct);
            b.setAttribute("aria-checked", isAct ? "true" : "false");
          });
          const previewPill = document.getElementById("tvj-title-preview-pill");
          if (previewPill) {
            previewPill.className = `tvj-title-preview-pill${picked ? (pickedMeta.isEarned ? " is-earned" : "") : " is-empty"}`;
            previewPill.innerHTML = picked
              ? `${tvjIcon(pickedMeta.icon || "award", "tvj-title-chip-ico")}<span>${escapeHtml(picked)}</span>`
              : `<span>بدون لقب</span>`;
          }
        });
      });

      this.root.querySelectorAll("[data-toggle-live-title]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.liveTitlePickerOpen = !this.liveTitlePickerOpen;
          this._render(true);
        });
      });

      this.root.querySelectorAll("[data-live-pick-title]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (this.titleUpdateBusy || !sync || typeof sync.updatePlayerTitle !== "function") return;
          const nextTitle = tvjSanitizeTitle(btn.dataset.livePickTitle || "");
          this.titleUpdateBusy = true;
          this.playerTitle = nextTitle;
          this.formTitle = nextTitle;
          this._render(true);
          try {
            await sync.updatePlayerTitle(nextTitle);
            if (!this._simEmbedMode && window.SeenJeemProfile && typeof window.SeenJeemProfile.setSelectedTitle === "function") {
              window.SeenJeemProfile.setSelectedTitle(nextTitle);
            }
            this.liveTitlePickerOpen = false;
            this.statusBanner = nextTitle ? `تم تحديث لقبك إلى «${nextTitle}» على التلفزيون` : "تم إزالة اللقب";
            setTimeout(() => {
              if (this.statusBanner.includes("اللقب") || this.statusBanner.includes("لقبك")) {
                this.statusBanner = "";
                this._render(true);
              }
            }, 2600);
          } catch (_err) {
            this.errorMsg = "تعذّر تحديث اللقب حالياً، حاول مجدداً.";
          } finally {
            this.titleUpdateBusy = false;
            this._render(true);
          }
        });
      });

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
          this._executeJoin({
            roomCode: code,
            name,
            title: this.formTitle,
            team: this.formTeam,
            role: this.formRole
          });
        });
      }

      // 2) الخروج من الغرفة + زر محاكي الأدمن + أزرار التبليغ عن خطأ بالسؤال (في الهوست واللاعب بدون تسريب)
      this.root.querySelectorAll("[data-tvj-report-q]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!window.TaaleelahQuestionReporter || !this.room) return;
          const kind = btn.getAttribute("data-tvj-report-q");
          const st = this.room.state || {};
          if (kind === "feud") {
            const pub = (this.room.partyGame && this.room.partyGame.public) || {};
            const priv = (sync && typeof sync.getHostPartyPrivate === "function" ? sync.getHostPartyPrivate() : null) || {};
            const qId = String(priv.questionId || pub.questionId || pub.roundKey || "").trim();
            if (!qId) return;
            window.TaaleelahQuestionReporter.open({
              gameId: "audience-challenge",
              gameName: "تحدي الجمهور (تعليلة TV)",
              categoryId: String(priv.pack || pub.packId || "daily_life"),
              categoryName: String(priv.packName || pub.packName || "تحدي الجمهور"),
              questionId: qId,
              points: 100,
              questionText: String(priv.question || pub.question || ""),
              sourceMode: "tv",
              questionSnapshot: {
                id: qId,
                pack: String(priv.pack || pub.packId || "daily_life"),
                question: String(priv.question || pub.question || ""),
                answers: Array.isArray(priv.answers)
                  ? priv.answers.map((a) => ({ text: a.text, points: a.points, aliases: a.aliases || [] }))
                  : []
              }
            });
            return;
          }
          if (!st.questionId && !st.questionText) return;
          const isPlayer = kind === "player";
          window.TaaleelahQuestionReporter.open({
            gameId: "seen-jeem",
            gameName: st.activeGameName || "التحدي الثقافي (تعليلة TV)",
            categoryId: String(st.categoryId || ""),
            categoryName: String(st.categoryName || "التحدي الثقافي"),
            questionId: String(st.questionId || `tv_q_${Date.now()}`),
            points: Number(st.baseQuestionPoints || st.questionPoints) || 200,
            questionText: String(st.questionText || ""),
            sourceMode: "tv",
            questionSnapshot: {
              id: String(st.questionId || ""),
              categoryId: String(st.categoryId || ""),
              categoryName: String(st.categoryName || ""),
              question: String(st.questionText || ""),
              answer: isPlayer && !st.showAnswer ? "" : String(st.answerText || ""),
              hint: isPlayer && !st.showHint ? "" : String(st.hintText || ""),
              explanation: isPlayer && !st.showAnswer ? "" : String(st.explanationText || ""),
              points: Number(st.baseQuestionPoints || st.questionPoints) || 200,
              questionImage: String(st.questionImage || ""),
              videoUrl: String(st.videoUrl || ""),
              videoId: String(st.videoId || ""),
              visualType: String(st.visualType || "normal")
            }
          });
        });
      });

      const openSimBtn = document.getElementById("tvj-btn-open-sim");
      if (openSimBtn) {
        openSimBtn.addEventListener("click", () => {
          this._toggleAdminSimulator(openSimBtn);
        });
      }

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
          if (
            this.selectedGameId === "audience_challenge" &&
            window.TaaleelahTvPartyGames &&
            typeof window.TaaleelahTvPartyGames.ensureFeudBank === "function" &&
            !window.SeenJeemFamilyFeudBank
          ) {
            window.TaaleelahTvPartyGames.ensureFeudBank().then(() => {
              if (this.isOpenFlag && this.selectedGameId === "audience_challenge") this._render(true);
            });
          }
          this._render(true);
        });
      });

      const catSel = document.getElementById("tvj-cat-select");
      if (catSel) {
        catSel.addEventListener("change", () => {
          this.selectedCategoryId = catSel.value || "all";
          this.subcatSearchQuery = "";
          this._render(true);
        });
      }

      this.root.querySelectorAll("[data-pick-main-group]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.selectedCategoryId = btn.dataset.pickMainGroup || "all";
          this.subcatSearchQuery = "";
          this._render(true);
        });
      });

      // البحث والتحديد المتعدد للفئات الفرعية (لجميع الألعاب + من غير كلام + مين برا السالفة)
      const getSubcatStateKey = (scope) =>
        scope === "charades"
          ? "charadesSubcategoryIds"
          : scope === "ool"
            ? "oolSelectedSubcategoryIds"
            : "selectedSubcategoryIds";

      const subSearchInp = document.getElementById("tvj-subcat-search");
      if (subSearchInp) {
        subSearchInp.addEventListener("input", () => {
          const caret = subSearchInp.selectionStart || subSearchInp.value.length;
          this.subcatSearchQuery = subSearchInp.value;
          this._render(true);
          const nextInp = document.getElementById("tvj-subcat-search");
          if (nextInp) {
            nextInp.focus();
            try {
              nextInp.setSelectionRange(caret, caret);
            } catch (_e) {}
          }
        });
      }

      this.root.querySelectorAll("[data-toggle-subcat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.toggleSubcat;
          const scope = btn.dataset.subcatScope || "quiz";
          const maxSelect = Number(btn.dataset.maxSelect) || 0;
          const key = getSubcatStateKey(scope);
          const cur = Array.isArray(this[key]) ? this[key].slice() : [];
          const idx = cur.indexOf(id);
          if (idx >= 0) {
            cur.splice(idx, 1);
          } else {
            if (maxSelect > 0 && cur.length >= maxSelect) {
              this.errorMsg = `يمكنك اختيار ${maxSelect} فئات كحد أقصى للوحة التحدي الثقافي — ألغِ فئة أولاً لتبديلها.`;
              this._render(true);
              return;
            }
            this.errorMsg = "";
            cur.push(id);
          }
          this[key] = cur;
          this._render(true);
        });
      });

      const randomFillBtn = document.getElementById("tvj-subcat-random-fill");
      if (randomFillBtn) {
        randomFillBtn.addEventListener("click", () => {
          const scope = randomFillBtn.dataset.subcatScope || "quiz";
          const maxSelect = Math.max(1, Number(randomFillBtn.dataset.maxSelect) || 6);
          const key = getSubcatStateKey(scope);
          const cur = Array.isArray(this[key]) ? this[key].slice(0, maxSelect) : [];
          const curSet = new Set(cur);
          const allCats = sync && typeof sync.getAvailableCategories === "function" ? sync.getAvailableCategories() : [];
          const pool = allCats
            .filter((c) => c && !curSet.has(c.id))
            .sort(() => Math.random() - 0.5);
          while (cur.length < maxSelect && pool.length > 0) {
            cur.push(pool.shift().id);
          }
          this.errorMsg = "";
          this[key] = cur;
          this._render(true);
        });
      }

      const selAllBtn = document.getElementById("tvj-subcat-select-all");
      if (selAllBtn) {
        selAllBtn.addEventListener("click", () => {
          const scope = selAllBtn.dataset.subcatScope || "quiz";
          const key = getSubcatStateKey(scope);
          const visibleIds = Array.from(this.root.querySelectorAll(`[data-toggle-subcat][data-subcat-scope="${scope}"]`))
            .map((el) => el.dataset.toggleSubcat)
            .filter(Boolean);
          const merged = Array.from(new Set([...(this[key] || []), ...visibleIds]));
          this[key] = merged;
          this._render(true);
        });
      }

      const clrAllBtn = document.getElementById("tvj-subcat-clear-all");
      if (clrAllBtn) {
        clrAllBtn.addEventListener("click", () => {
          const scope = clrAllBtn.dataset.subcatScope || "quiz";
          const key = getSubcatStateKey(scope);
          this[key] = [];
          this._render(true);
        });
      }

      const charadesActorSel = document.getElementById("tvj-charades-actor-select");
      if (charadesActorSel) {
        charadesActorSel.addEventListener("change", () => {
          this.charadesActorId = charadesActorSel.value || "";
        });
      }

      this.root.querySelectorAll("[data-charades-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.charadesDurationSec = Number(btn.dataset.charadesDur) || 90;
          this._render(true);
        });
      });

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
        startRoundBtn.addEventListener("click", async () => {
          const party = window.TaaleelahTvPartyGames;
          this.errorMsg = "";
          if (this.selectedGameId === "audience_challenge" && party) {
            startRoundBtn.disabled = true;
            const res = await party.startAudienceChallenge({
              packId: this.feudPackId,
              totalRounds: this.feudTotalRounds,
              enableFastMoney: this.feudEnableFastMoney,
              teamNames: {
                A: this.teamANameInput,
                B: this.teamBNameInput
              }
            });
            startRoundBtn.disabled = false;
            if (res && !res.ok) {
              this.errorMsg = res.error || "تعذّر بدء لعبة تحدي الجمهور.";
              this._render(true);
            }
            return;
          }
          if (this.selectedGameId === "charades" && party) {
            const res = await party.startCharades({
              selectedSubcategoryIds: this.charadesSubcategoryIds,
              durationSec: this.charadesDurationSec,
              actorPlayerId: this.charadesActorId || null,
              teamNames: {
                A: this.teamANameInput,
                B: this.teamBNameInput
              }
            });
            if (res && !res.ok) {
              this.errorMsg = res.error || "تعذّر بدء لعبة من غير كلام.";
              this._render(true);
            }
            return;
          }
          if (this.selectedGameId === "out_of_loop" && party) {
            const res = await party.startOutOfLoop({
              categoryId: this.oolCategoryId,
              selectedSubcategoryIds: this.oolSelectedSubcategoryIds,
              outOfLoopCount: this.oolOutCount,
              discussionSec: this.oolDiscussionSec
            });
            if (res && !res.ok) {
              this.errorMsg = res.error || "تعذّر بدء مين برا السالفة.";
              this._render(true);
            }
            return;
          }
          if (this.selectedGameId === "mafia" && party) {
            const res = await party.startMafia({
              mafiaCount: this.mafiaCount,
              silencerEnabled: this.mafiaSilencerEnabled,
              doctorEnabled: this.mafiaDoctorEnabled,
              detectiveEnabled: this.mafiaDetectiveEnabled,
              nightSec: this.mafiaNightSec,
              discussionSec: this.mafiaDiscussionSec,
              defenseSec: this.mafiaDefenseSec
            });
            if (res && !res.ok) {
              this.errorMsg = res.error || "تعذّر بدء لعبة المافيا.";
              this._render(true);
            }
            return;
          }
          sync.startGame({
            gameId: this.selectedGameId,
            categoryId: this.selectedCategoryId,
            selectedSubcategoryIds: this.selectedSubcategoryIds,
            durationSec: this.selectedDurationSec,
            teamNames: {
              A: this.teamANameInput,
              B: this.teamBNameInput
            }
          });
        });
      }

      // 4أ) إعدادات لعبة «تحدي الجمهور» في لوحة بدء الجولة
      const feudPackSel = document.getElementById("tvj-feud-pack-select");
      if (feudPackSel) {
        feudPackSel.addEventListener("change", () => {
          this.feudPackId = feudPackSel.value || "all";
        });
      }
      this.root.querySelectorAll("[data-feud-rounds]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = Number(btn.dataset.feudRounds);
          if ([3, 4, 5].includes(n)) {
            this.feudTotalRounds = n;
            this._render(true);
          }
        });
      });
      const toggleFeudFmBtn = document.getElementById("tvj-toggle-feud-fm");
      if (toggleFeudFmBtn) {
        toggleFeudFmBtn.addEventListener("click", () => {
          this.feudEnableFastMoney = !this.feudEnableFastMoney;
          this._render(true);
        });
      }

      // 4ب) إعدادات ألعاب الحفلات في لوحة بدء الجولة (مين برا السالفة + المافيا)
      const oolCatSel = document.getElementById("tvj-ool-cat-select");
      if (oolCatSel) {
        oolCatSel.addEventListener("change", () => {
          this.oolCategoryId = oolCatSel.value || "random";
        });
      }

      this.root.querySelectorAll("[data-ool-count]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.oolOutCount = Number(btn.dataset.oolCount) === 2 ? 2 : 1;
          this._render(true);
        });
      });

      this.root.querySelectorAll("[data-ool-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.oolDiscussionSec = Number(btn.dataset.oolDur) || 120;
          this._render(true);
        });
      });

      this.root.querySelectorAll("[data-mafia-count]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.mafiaCount = Math.max(1, Math.min(3, Number(btn.dataset.mafiaCount) || 1));
          this._render(true);
        });
      });

      const toggleSilencerBtn = document.getElementById("tvj-toggle-mafia-silencer");
      if (toggleSilencerBtn) {
        toggleSilencerBtn.addEventListener("click", () => {
          const players = this._getPlayersList().filter((p) => p.online !== false && p.role !== "audience");
          const curOn = this.mafiaSilencerEnabled === null ? players.length >= 5 : Boolean(this.mafiaSilencerEnabled);
          this.mafiaSilencerEnabled = !curOn;
          this._render(true);
        });
      }

      const toggleDocBtn = document.getElementById("tvj-toggle-mafia-doc");
      if (toggleDocBtn) {
        toggleDocBtn.addEventListener("click", () => {
          this.mafiaDoctorEnabled = !this.mafiaDoctorEnabled;
          this._render(true);
        });
      }

      const toggleDetBtn = document.getElementById("tvj-toggle-mafia-det");
      if (toggleDetBtn) {
        toggleDetBtn.addEventListener("click", () => {
          this.mafiaDetectiveEnabled = !this.mafiaDetectiveEnabled;
          this._render(true);
        });
      }

      // 4ج) درع الخصوصية ثلاثي الأبعاد «اضغط مطولاً لكشف بطاقتك» (3D Flip Hold-to-Peek)
      const shieldBtn = document.getElementById("tvj-secret-shield");
      if (shieldBtn) {
        const startPeek = (e) => {
          if (e && e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
          if (e && e.cancelable && e.type !== "pointerdown") e.preventDefault();
          if (this.secretPeeking) return;
          if (this._peekReleaseTimer) {
            clearTimeout(this._peekReleaseTimer);
            this._peekReleaseTimer = null;
          }
          this.secretPeeking = true;
          this._bindPeekReleaseListeners();

          const frontSlot = document.getElementById("tvj-secret-front-slot");
          const pub = this.room && this.room.partyGame && this.room.partyGame.public;
          if (frontSlot && pub) {
            const effectiveSecret = this._resolveEffectiveSecret(pub, this.myPartySecret);
            if (effectiveSecret && effectiveSecret.roundId === pub.roundId) {
              const cardMeta = this._getPeekCardMeta(pub, effectiveSecret);
              if (cardMeta) {
                shieldBtn.style.setProperty("--card-accent", cardMeta.accentColor);
                shieldBtn.style.setProperty("--card-glow", cardMeta.glowColor);
              }
              frontSlot.innerHTML = this._buildSecretFrontFaceHtml(pub, effectiveSecret);
              this._wirePartyArtFallbacks(frontSlot);
              shieldBtn.setAttribute("aria-pressed", "true");
              // إجبار المتصفح على قراءة الوضعية الابتدائية قبل التبديل لضمان تشغيل 3D Flip بسلاسة 420ms
              void shieldBtn.offsetWidth;
              shieldBtn.classList.add("is-peeking");
              return;
            }
          }
          this._render(true);
        };
        shieldBtn.addEventListener("pointerdown", startPeek);
        shieldBtn.addEventListener("touchstart", startPeek, { passive: false });
        shieldBtn.addEventListener("mousedown", startPeek);
        shieldBtn.addEventListener("keydown", startPeek);
        shieldBtn.addEventListener("contextmenu", (e) => e.preventDefault());
      }

      const partyReadyBtn = document.getElementById("tvj-btn-party-ready");
      if (partyReadyBtn) {
        partyReadyBtn.addEventListener("click", () => {
          partyReadyBtn.disabled = true;
          sync.markPartyReady();
        });
      }

      // التصويت السري (مين برا السالفة + التصويت النهاري للمافيا)
      this.root.querySelectorAll("[data-party-vote]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const pub = this.room && this.room.partyGame && this.room.partyGame.public;
          if (!pub || this._partyBusy) return;
          const targetId = btn.dataset.partyVote;
          if (!targetId) return;
          this._partyBusy = true;
          const phaseKey =
            pub.gameType === "out_of_loop"
              ? "voting"
              : `day_voting_${Number(pub.nightNumber) || 1}_r${Number(pub.revoteCount) || 0}`;
          try {
            await sync.submitPartyAction({
              roundId: pub.roundId,
              phase: phaseKey,
              actionPayload: { targetId },
              markVoted: true
            });
          } finally {
            this._partyBusy = false;
          }
        });
      });

      // تخمين الكلمة الأخيرة لخارج السالفة
      this.root.querySelectorAll("[data-ool-guess]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const pub = this.room && this.room.partyGame && this.room.partyGame.public;
          if (!pub || this._partyBusy) return;
          const guessedWord = btn.dataset.oolGuess;
          if (!guessedWord) return;
          this._partyBusy = true;
          this._submittedActionKey = `${pub.roundId}:final_guess`;
          this._render(true);
          try {
            await sync.submitPartyAction({
              roundId: pub.roundId,
              phase: "final_guess",
              actionPayload: { guessedWord },
              markActed: true
            });
          } finally {
            this._partyBusy = false;
          }
        });
      });

      // إجراءات الليل السرية المتسلسلة في المافيا (مافيا / مُسكّت / طبيب / محقق — معزل تام بدون markActed في public!)
      this.root.querySelectorAll("[data-mafia-night-target]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const pub = this.room && this.room.partyGame && this.room.partyGame.public;
          if (!pub || this._partyBusy) return;
          const targetId = btn.dataset.mafiaNightTarget;
          const actionType = btn.dataset.mafiaActionType || "wait";
          const nightNum = Number(pub.nightNumber) || 1;
          const stepPhase = btn.dataset.mafiaStepPhase || pub.nightStepActionPhase || `night_${nightNum}`;
          const stepKey = `${pub.roundId}:${stepPhase}`;
          this._partyBusy = true;
          // للمحقق: عند إرسال inspect ننتظر ظهور النتيجة أولاً، وعند inspect_ack نعلّم الدور مكتمل
          if (actionType !== "inspect") {
            this._submittedNightSteps.add(stepKey);
          }
          this._render(true);
          try {
            const payload =
              actionType === "inspect_ack"
                ? { actionType: "inspect_ack", targetId, ack: true }
                : { actionType, targetId };
            await sync.submitPartyAction({
              roundId: pub.roundId,
              phase: stepPhase,
              actionPayload: payload,
              markActed: false
            });
          } catch (err) {
            this._submittedNightSteps.delete(stepKey);
            try {
              console.warn("[TaaleelahTvJoinView] night action submit failed:", (err && err.message) || err);
            } catch (_e) {}
            this.errorMsg = "تعذّر إرسال قرارك الليلي — حاول الضغط مجدداً.";
          } finally {
            this._partyBusy = false;
            this._render(true);
          }
        });
      });

      // أزرار الممثّل على جواله الخاص في لعبة «من غير كلام» (صح / تخطي / الكلمة التالية)
      this.root.querySelectorAll("[data-charades-actor-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const pub = this.room && this.room.partyGame && this.room.partyGame.public;
          if (!pub || pub.gameType !== "charades" || this._partyBusy) return;
          const actionType = btn.dataset.charadesActorAct;
          if (!actionType) return;
          this._partyBusy = true;
          btn.disabled = true;
          const cardNum = Number(pub.cardNumber) || 1;
          try {
            await sync.submitPartyAction({
              roundId: pub.roundId,
              phase: `charades_card_${cardNum}`,
              actionPayload: { actionType },
              markActed: false
            });
          } finally {
            this._partyBusy = false;
          }
        });
      });

      // أزرار تحكم المُقدّم في مراحل ألعاب الحفلات
      this.root.querySelectorAll("[data-party-host-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const party = window.TaaleelahTvPartyGames;
          const act = btn.dataset.partyHostAct;
          if (!party || !act || this._partyBusy) return;
          this._partyBusy = true;
          btn.disabled = true;
          this.errorMsg = "";
          try {
            const pub = this.room && this.room.partyGame && this.room.partyGame.public;
            if (act === "charades_correct") await party.markCharadesOutcome("correct");
            else if (act === "charades_skip") await party.markCharadesOutcome("skip");
            else if (act === "charades_timeout") await party.markCharadesOutcome("timeout");
            else if (act === "charades_next") await party.nextCharadesCard({ resetTimer: false });
            else if (act === "charades_switch_actor") await party.switchCharadesActor();
            else if (act === "ool_discussion") await party.advanceOutOfLoopToDiscussion();
            else if (act === "ool_next_pair") await party.nextOutOfLoopTurnPair();
            else if (act === "ool_voting") await party.startOutOfLoopVoting();
            else if (act === "ool_resolve_vote") await party.resolveOutOfLoopVoting();
            else if (act === "ool_resolve_guess") await party.resolveOutOfLoopFinalGuess();
            else if (act === "ool_replay") {
              const res = await party.startOutOfLoop({
                categoryId: this.oolCategoryId,
                selectedSubcategoryIds: this.oolSelectedSubcategoryIds,
                outOfLoopCount: this.oolOutCount,
                discussionSec: this.oolDiscussionSec
              });
              if (res && !res.ok) this.errorMsg = res.error || "";
            } else if (act === "mafia_night") await party.startMafiaNight(1);
            else if (act === "mafia_skip_night_step") await party.skipCurrentMafiaNightStep();
            else if (act === "mafia_confirm_morning") await party.confirmMafiaMorning();
            else if (act === "mafia_resolve_night") await party.resolveMafiaNight();
            else if (act === "mafia_discussion") await party.startMafiaDiscussion();
            else if (act === "mafia_voting") await party.startMafiaDayVoting({ isRevote: false });
            else if (act === "mafia_resolve_vote") await party.resolveMafiaDayVoting();
            else if (act === "mafia_defense_timer") await party.toggleMafiaDefenseTimer();
            else if (act === "mafia_revote") await party.revoteMafiaDayVoting();
            else if (act === "mafia_confirm_elim") {
              await party.confirmMafiaDefenseElimination(btn.dataset.elimTarget || null);
            } else if (act === "mafia_acquit_night") {
              await party.acquitMafiaDefenseToNight();
            } else if (act === "mafia_next_night") {
              const nextN = (Number(pub && pub.nightNumber) || 1) + 1;
              await party.startMafiaNight(nextN);
            } else if (act === "mafia_replay") {
              const res = await party.startMafia({
                mafiaCount: this.mafiaCount,
                silencerEnabled: this.mafiaSilencerEnabled,
                doctorEnabled: this.mafiaDoctorEnabled,
                detectiveEnabled: this.mafiaDetectiveEnabled,
                nightSec: this.mafiaNightSec,
                discussionSec: this.mafiaDiscussionSec,
                defenseSec: this.mafiaDefenseSec
              });
              if (res && !res.ok) this.errorMsg = res.error || "";
            } else if (act === "feud_replay") {
              const res = await party.startAudienceChallenge({
                packId: this.feudPackId,
                totalRounds: this.feudTotalRounds,
                enableFastMoney: this.feudEnableFastMoney,
                teamNames: { A: this.teamANameInput, B: this.teamBNameInput }
              });
              if (res && !res.ok) this.errorMsg = res.error || "";
            } else if (act === "end_to_recap") {
              await sync.endRound({ backToLobby: false });
            } else if (act === "exit_lobby") {
              await sync.exitPartyGame();
            }
          } finally {
            this._partyBusy = false;
            this._render(true);
          }
        });
      });

      // 5) أزرار التحكم أثناء اللعب
      const bindClick = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("click", fn);
      };

      bindClick("tvj-btn-toggle-hint", () => sync.toggleHint());
      bindClick("tvj-btn-toggle-answer", () => sync.toggleAnswer());
      bindClick("tvj-btn-skip-memory-preview", () => {
        if (typeof sync.finishMemoryPreview === "function") {
          sync.finishMemoryPreview({ fromTimer: false });
        }
      });
      bindClick("tvj-btn-next-q", () => sync.goToNextQuestion({ isSkip: false }));
      bindClick("tvj-btn-skip-q", () => sync.goToNextQuestion({ isSkip: true }));
      bindClick("tvj-btn-mute-tv", () => sync.toggleTvMute());
      bindClick("tvj-btn-mute-narrator", () => sync.toggleNarratorMute());

      this.root.querySelectorAll("[data-tvj-theme]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const chosen = btn.dataset.tvjTheme || "original";
          if (window.TaaleelahTheme && typeof window.TaaleelahTheme.apply === "function") {
            window.TaaleelahTheme.apply(chosen, { persist: true });
          } else {
            document.documentElement.dataset.theme = chosen;
          }
          if (sync && typeof sync.setRoomTheme === "function") {
            sync.setRoomTheme(chosen).catch(() => {});
          }
        });
      });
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

      // 5ب) أزرار لوحة التحدي الثقافي التفاعلية (6×6) على الريموت
      this.root.querySelectorAll("[data-board-col][data-board-tile]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (this._boardBusy || btn.disabled) return;
          const colIdx = Number(btn.dataset.boardCol);
          const tileIdx = Number(btn.dataset.boardTile);
          this._boardBusy = true;
          btn.disabled = true;
          try {
            await sync.selectBoardTile(colIdx, tileIdx);
          } finally {
            this._boardBusy = false;
            this._render(true);
          }
        });
      });

      this.root.querySelectorAll("[data-board-award]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (this._boardBusy) return;
          const award = btn.dataset.boardAward || "none";
          this._boardBusy = true;
          try {
            await sync.completeBoardQuestion({ awardTeam: award });
          } finally {
            this._boardBusy = false;
            this._render(true);
          }
        });
      });

      bindClick("tvj-btn-board-return-unused", async () => {
        if (this._boardBusy) return;
        this._boardBusy = true;
        try {
          await sync.returnToBoardWithoutConsuming();
        } finally {
          this._boardBusy = false;
          this._render(true);
        }
      });

      bindClick("tvj-btn-board-double2x", async () => {
        if (this._boardBusy) return;
        this._boardBusy = true;
        try {
          await sync.activateBoardDouble2x();
        } finally {
          this._boardBusy = false;
          this._render(true);
        }
      });

      bindClick("tvj-btn-board-swap", async () => {
        if (this._boardBusy) return;
        this._boardBusy = true;
        try {
          await sync.swapBoardQuestion();
        } finally {
          this._boardBusy = false;
          this._render(true);
        }
      });

      const switchTurnBtn = document.getElementById("tvj-btn-board-switch-turn");
      if (switchTurnBtn) {
        switchTurnBtn.addEventListener("click", () => {
          sync.setBoardActiveTeam(Number(switchTurnBtn.dataset.switchTeam) || 1);
        });
      }

      // 5ج) أزرار تعديل النقاط الفردية (+100 / -100) في «مين برا السالفة»
      this.root.querySelectorAll("[data-ool-score-player]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pid = btn.dataset.oolScorePlayer;
          const delta = Number(btn.dataset.oolScoreDelta) || 0;
          const party = window.TaaleelahTvPartyGames;
          if (pid && party && typeof party.adjustOutOfLoopPlayerScore === "function") {
            party.adjustOutOfLoopPlayerScore(pid, delta);
          }
        });
      });

      // 5د) أزرار وإدخالات تحكم المُقدّم في لعبة «تحدي الجمهور» (Family Feud)
      const feudSmartInp = document.getElementById("tvj-feud-smart-input");
      const feudSmartBtn = document.getElementById("tvj-feud-smart-btn");
      const runFeudSmartMatch = async () => {
        const typed = String((feudSmartInp && feudSmartInp.value) || this._feudMatcherQuery || "").trim();
        this._feudMatcherQuery = typed;
        if (!typed) {
          this._feudMatcherFeedback = { kind: "info", text: "⌨️ اكتب إجابة اللاعب للمطابقة." };
          this._render(true);
          return;
        }
        const pub = this.room && this.room.partyGame && this.room.partyGame.public;
        const bundle = sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
        const priv = bundle && bundle.hostPrivate;
        const allAnswers = priv && Array.isArray(priv.allAnswers) ? priv.allAnswers : [];
        const mult = Number(pub && pub.multiplier) || 1;
        if (pub && pub.phase === "faceoff" && !pub.buzzWinner && (!pub.faceOff || pub.faceOff.firstTeamIdx === null)) {
          this._feudMatcherFeedback = { kind: "info", text: "🔔 اضغط جرس أحد الفريقين أو اختر الفريق البادئ أولاً" };
          this._render(true);
          return;
        }
        const pos = this._matchFeudHostInput(allAnswers, typed);
        if (pos >= 0 && allAnswers[pos]) {
          const matched = allAnswers[pos];
          const targetIdx = matched.idx !== undefined ? Number(matched.idx) : pos;
          this._feudLastMatchedIdx = targetIdx;
          if (matched.revealed) {
            this._feudMatcherFeedback = { kind: "info", text: `ℹ️ الإجابة #${matched.rank || pos + 1} «${matched.text}» مكشوفة مسبقاً!` };
            this._feudMatcherQuery = "";
            this._render(true);
            return;
          }
          this._feudMatcherFeedback = {
            kind: "match",
            text: `✅ تطابقت وتم الكشف: #${matched.rank || pos + 1} «${matched.text}» (+${(Number(matched.points) || 0) * mult})`
          };
          this._feudMatcherQuery = "";
          const res = await sync.dispatchFeudHostAction("REVEAL_ANSWER", { idx: targetIdx });
          if (res && !res.ok && res.error) {
            this._feudMatcherFeedback = { kind: "info", text: res.error };
          }
          this._render(true);
          const nextInp = document.getElementById("tvj-feud-smart-input");
          if (nextInp) nextInp.focus();
        } else {
          this._feudLastMatchedIdx = -1;
          this._feudMatcherFeedback = { kind: "miss", text: `❌ لا يوجد تطابق لـ «${typed}» — يمكنك احتساب خطأ (X).` };
          this._render(true);
        }
      };
      if (feudSmartInp) {
        feudSmartInp.addEventListener("input", () => {
          this._feudMatcherQuery = feudSmartInp.value;
        });
        feudSmartInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            runFeudSmartMatch();
          }
        });
      }
      if (feudSmartBtn) feudSmartBtn.addEventListener("click", runFeudSmartMatch);

      this.root.querySelectorAll("[data-feud-reveal]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.feudReveal);
          const res = await sync.dispatchFeudHostAction("REVEAL_ANSWER", { idx });
          if (res && !res.ok && res.error) {
            this.errorMsg = res.error;
            this._render(true);
          }
        });
      });

      this.root.querySelectorAll("[data-feud-cmd]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cmd = btn.dataset.feudCmd;
          if (!cmd) return;
          const payload = {};
          if (btn.dataset.feudAction) payload.action = btn.dataset.feudAction;
          if (btn.dataset.feudTeam !== undefined) payload.teamIdx = Number(btn.dataset.feudTeam);
          const res = await sync.dispatchFeudHostAction(cmd, payload);
          if (res && !res.ok && res.error) {
            this.errorMsg = res.error;
            this._render(true);
          }
        });
      });

      this.root.querySelectorAll("[data-feud-fm-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sync.dispatchFeudHostAction("FM_SET_ACTIVE_Q", { qIdx: Number(btn.dataset.feudFmQ) });
        });
      });

      this.root.querySelectorAll("[data-feud-fm-pick-text]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const bundle = sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
          const fm = bundle && bundle.hostPrivate && bundle.hostPrivate.fastMoneyPrivate;
          const pIdx = fm && fm.subPhase === "p2" ? 1 : 0;
          sync.dispatchFeudHostAction("FM_SET_ANSWER", {
            playerIdx: pIdx,
            qIdx: fm ? fm.activeQIdx : 0,
            text: btn.dataset.feudFmPickText || "",
            points: Number(btn.dataset.feudFmPickPts) || 0
          });
        });
      });

      const feudFmSave = document.getElementById("tvj-feud-fm-save");
      const feudFmText = document.getElementById("tvj-feud-fm-text");
      const submitFeudFmCustom = () => {
        const bundle = sync && typeof sync.getHostPartyBundle === "function" ? sync.getHostPartyBundle() : null;
        const fm = bundle && bundle.hostPrivate && bundle.hostPrivate.fastMoneyPrivate;
        const pIdx = fm && fm.subPhase === "p2" ? 1 : 0;
        const txt = document.getElementById("tvj-feud-fm-text")?.value || "";
        const ptsRaw = document.getElementById("tvj-feud-fm-pts")?.value;
        const pts = ptsRaw !== "" && ptsRaw !== undefined && Number(ptsRaw) > 0 ? Number(ptsRaw) : null;
        sync.dispatchFeudHostAction("FM_SET_ANSWER", {
          playerIdx: pIdx,
          qIdx: fm ? fm.activeQIdx : 0,
          text: txt,
          points: pts
        });
      };
      if (feudFmSave) feudFmSave.addEventListener("click", submitFeudFmCustom);
      if (feudFmText) {
        feudFmText.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submitFeudFmCustom();
          }
        });
      }

      // 6) نقل دور المُقدّم
      this.root.querySelectorAll("[data-transfer-host]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const targetId = btn.dataset.transferHost;
          if (!targetId) return;
          await sync.transferHost(targetId);
          this.hostSubTab = "remote";
        });
      });

      // 7) لوحة مؤثرات المذيع (للمضيف فقط) + أزرار التفاعلات الحية وزر تحميل/مشاركة بطاقة التتويج 9:16
      const sbToggleBtn = document.getElementById("tvj-btn-toggle-soundboard");
      if (sbToggleBtn) {
        sbToggleBtn.addEventListener("click", () => {
          this.soundboardOpen = !this.soundboardOpen;
          const card = document.getElementById("tvj-host-soundboard");
          const body = document.getElementById("tvj-soundboard-body");
          if (card && body) {
            card.classList.toggle("is-open", this.soundboardOpen);
            card.classList.toggle("is-collapsed", !this.soundboardOpen);
            body.hidden = !this.soundboardOpen;
            sbToggleBtn.setAttribute("aria-expanded", this.soundboardOpen ? "true" : "false");
            const chev = sbToggleBtn.querySelector(".tvj-sb-chevron");
            if (chev) chev.innerHTML = tvjIcon(this.soundboardOpen ? "chevron-up" : "chevron-down");
          } else {
            this._render(true);
          }
        });
      }

      this.root.querySelectorAll("[data-host-sfx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const sfxType = btn.dataset.hostSfx;
          if (sfxType) this._handleTriggerHostSfx(sfxType);
        });
      });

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
                  ? "تمت مشاركة بطاقة الستوري بنجاح"
                  : `تم تنزيل بطاقة الستوري (${res.filename})`;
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
          if (window.TaaleelahHaptics) {
            window.TaaleelahHaptics.buzzer();
          }
          try {
            const st = (this.room && this.room.state) || {};
            const pgPub = this.room && this.room.partyGame && this.room.partyGame.public;
            const activeRoundId =
              pgPub && pgPub.gameType === "audience_challenge"
                ? pgPub.roundKey || st.roundId || null
                : st.roundId || null;
            const res = await sync.pressBuzzer({
              playerId: this.playerId,
              playerName: this.playerName,
              playerTeam: this.playerTeam,
              roundId: activeRoundId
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

      // 9) أحداث السؤال الحاسم السري للجميع (TV Final Wager — Stage I6)
      bindClick("tvj-btn-open-fw-setup", () => {
        this._fwSetupOpen = !this._fwSetupOpen;
        this.errorMsg = "";
        this._render(true);
      });
      bindClick("tvj-btn-cancel-fw", () => {
        this._fwSetupOpen = false;
        this._render(true);
      });
      const fwCatSel = document.getElementById("tvj-fw-cat-select");
      if (fwCatSel) {
        fwCatSel.addEventListener("change", () => {
          this._fwSelectedCatId = fwCatSel.value || "random";
        });
      }
      bindClick("tvj-btn-start-fw", () => this._handleStartFinalWager());
      bindClick("tvj-fw-reveal-question", () => this._handleFinalWagerRevealQuestion());
      bindClick("tvj-fw-start-reveal", () => this._handleFinalWagerStartReveal());
      bindClick("tvj-fw-reveal-next", () => this._handleFinalWagerRevealNext());
      bindClick("tvj-fw-clear", () => {
        if (sync && typeof sync.clearFinalWagerRound === "function") {
          sync.clearFinalWagerRound({ endSession: false });
        }
      });
      bindClick("tvj-fw-finish-recap", () => {
        if (sync && typeof sync.clearFinalWagerRound === "function") {
          sync.clearFinalWagerRound({ endSession: true });
        }
      });

      this.root.querySelectorAll("[data-fw-judge-team][data-fw-verdict]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._handleFinalWagerJudge(btn.dataset.fwJudgeTeam, btn.dataset.fwVerdict);
        });
      });

      const fwWagerInp = document.getElementById("tvj-fw-wager-input");
      if (fwWagerInp) {
        fwWagerInp.addEventListener("input", () => {
          this._fwWagerInput = fwWagerInp.value;
        });
      }
      this.root.querySelectorAll("[data-fw-quick-wager]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = String(btn.dataset.fwQuickWager || "0");
          this._fwWagerInput = val;
          const inp = document.getElementById("tvj-fw-wager-input");
          if (inp) inp.value = val;
        });
      });
      bindClick("tvj-fw-lock-wager", () => this._handlePlayerLockFinalWager());

      const fwAnsInp = document.getElementById("tvj-fw-answer-input");
      if (fwAnsInp) {
        fwAnsInp.addEventListener("input", () => {
          this._fwAnswerInput = fwAnsInp.value.slice(0, 160);
          const cntEl = document.getElementById("tvj-fw-char-count");
          if (cntEl) cntEl.textContent = `${this._fwAnswerInput.length}/160`;
        });
      }
      bindClick("tvj-fw-submit-answer", () => this._handlePlayerSubmitFinalAnswer());
    }
  }

  window.TaaleelahTvJoinView = new TaaleelahTvJoinView();
})();
