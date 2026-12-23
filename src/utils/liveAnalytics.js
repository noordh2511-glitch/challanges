/**
 * وحدة تتبع اللاعبين المباشر والإحصائيات الخفيفة (Lazy / Non-Blocking) — منصة تعليلة
 * ---------------------------------------------------------------------------------
 * - تُحمَّل بشكل غير متزامن بعد فتح الواجهة حتى لا تؤثر نهائياً على سرعة الـ Boot.
 * - تستخدم Firebase Realtime Database الحالي (seen-jeem-ad984) لمساري:
 *   1) analytics/live/{sessionId} — الحضور المباشر عبر /.info/connected + onDisconnect().remove()
 *   2) analytics/daily/{YYYY-MM-DD} (بتوقيت الأردن Asia/Amman) — عدّادات يومية مجمّعة خفيفة بـ increment()
 * - تُرسل app_version و bank_version كـ user properties وحدث لـ GA4 عند توفر window.gtag.
 */
(function () {
  "use strict";

  const APP_VERSION = String(window.TAALEELAH_APP_VERSION || "v6.0.48").trim();
  const VISITOR_STORAGE_KEY = "taaleelah_la_visitor_v1";
  const SHEETS_IDB_NAME = "taaleelah_sheets_bank_cache_db_v1";
  const SHEETS_IDB_STORE = "kv";
  const SHEETS_IDB_KEY = "sheetsBankPayload";
  const MAX_SINGLE_FLUSH_SEC = 14400; // 4 ساعات كحد أقصى للدفعة الواحدة حمايةً من قفزات الساعة

  const MODE_CATALOG = Object.freeze({
    home: { key: "home", label: "الشاشة الرئيسية", icon: "🏠", isGame: false },
    seen_jeem: { key: "seen_jeem", label: "سين جيم", icon: "🎯", isGame: true },
    family_feud: { key: "family_feud", label: "تحدي الجمهور", icon: "🎤", isGame: true },
    bara_salfa: { key: "bara_salfa", label: "مين برا السالفة", icon: "🕵️", isGame: true },
    mafia: { key: "mafia", label: "المافيا", icon: "🕶️", isGame: true },
    charades: { key: "charades", label: "من غير كلام", icon: "🎭", isGame: true },
    blitz: { key: "blitz", label: "جولة البرق", icon: "⚡", isGame: true },
    audio_challenge: { key: "audio_challenge", label: "تحدي الصوت", icon: "🎵", isGame: true },
    quiz_race: { key: "quiz_race", label: "تحدي الكل", icon: "🏁", isGame: true },
    taaleelah_tv: { key: "taaleelah_tv", label: "تعليلة TV", icon: "📺", isGame: true }
  });

  function getJordanDateKey(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Amman",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(d);
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      if (y && m && day) return `${y}-${m}-${day}`;
    } catch (_e) {}
    // Fallback: UTC+3 (توقيت الأردن القياسي الدائم)
    const ammanMs = d.getTime() + 3 * 60 * 60 * 1000;
    const iso = new Date(ammanMs).toISOString();
    return iso.slice(0, 10);
  }

  function toSafeVersionKey(raw, maxLen = 64) {
    const clean = String(raw || "unknown")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");
    return (clean || "unknown").slice(0, maxLen);
  }

  function formatVersionKeyForDisplay(safeKey) {
    const str = String(safeKey || "").trim();
    if (!str || str === "unknown" || str === "base") return str || "غير محدد";
    if (/^v\d+(_\d+)+$/i.test(str)) {
      return str.replace(/_/g, ".");
    }
    if (/^\d+_\d+_\d+_[a-f0-9]+$/i.test(str)) {
      return str.replace(/_/g, ".");
    }
    return str;
  }

  function detectDeviceType() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const urlMode = String(params.get("mode") || "").trim().toLowerCase();
      const pathname = String(window.location.pathname || "").trim().toLowerCase();
      if (urlMode === "tv" || urlMode === "display" || pathname === "/tv" || pathname === "/tv/") {
        return "tv";
      }
      const ua = String((navigator && navigator.userAgent) || "");
      if (/Tizen|Web0S|SMART-TV|SmartTV|AppleTV|Android TV|BRAVIA|CrKey|Roku|Viera|NetCast/i.test(ua)) {
        return "tv";
      }
      const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
      const narrowViewport = typeof window.innerWidth === "number" && window.innerWidth <= 900;
      const coarsePointer =
        typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      if (isMobileUa || (narrowViewport && coarsePointer)) {
        return "mobile";
      }
    } catch (_e) {}
    return "desktop";
  }

  function makeSessionId() {
    const rand =
      typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
        ? Array.from(crypto.getRandomValues(new Uint8Array(6)))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("")
        : Math.random().toString(36).slice(2, 10);
    return `s_${Date.now().toString(36)}_${rand}`;
  }

  function getOrCreateVisitorState(todayKey) {
    try {
      const raw = localStorage.getItem(VISITOR_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.visitorId === "string" && parsed.visitorId.length >= 6) {
          const isNewToday = parsed.lastVisitDate !== todayKey;
          if (isNewToday) {
            parsed.lastVisitDate = todayKey;
            localStorage.setItem(VISITOR_STORAGE_KEY, JSON.stringify(parsed));
          }
          return { visitorId: parsed.visitorId, isNewToday };
        }
      }
      const visitorId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(
        VISITOR_STORAGE_KEY,
        JSON.stringify({ visitorId, lastVisitDate: todayKey })
      );
      return { visitorId, isNewToday: true };
    } catch (_e) {
      return { visitorId: "ephemeral", isNewToday: false };
    }
  }

  function readManifestVersionFromIndexedDB() {
    return new Promise((resolve) => {
      try {
        if (
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.getManifestVersion === "function"
        ) {
          const bridgeVer = String(window.SeenJeemHostBridge.getManifestVersion() || "").trim();
          if (bridgeVer) {
            resolve(bridgeVer);
            return;
          }
        }
      } catch (_e) {}

      if (typeof indexedDB === "undefined") {
        resolve("");
        return;
      }

      let settled = false;
      const done = (val) => {
        if (!settled) {
          settled = true;
          resolve(String(val || "").trim());
        }
      };
      const timer = setTimeout(() => done(""), 2500);

      try {
        const req = indexedDB.open(SHEETS_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          // لا ننشئ شيئاً جديداً إذا لم يكن المخزن موجوداً بعد
        };
        req.onerror = () => {
          clearTimeout(timer);
          done("");
        };
        req.onsuccess = (ev) => {
          try {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(SHEETS_IDB_STORE)) {
              clearTimeout(timer);
              db.close();
              done("");
              return;
            }
            const tx = db.transaction(SHEETS_IDB_STORE, "readonly");
            const getReq = tx.objectStore(SHEETS_IDB_STORE).get(SHEETS_IDB_KEY);
            getReq.onsuccess = () => {
              clearTimeout(timer);
              const val = getReq.result;
              const mv = val && typeof val === "object" ? String(val.manifestVersion || "").trim() : "";
              try {
                db.close();
              } catch (_c) {}
              done(mv);
            };
            getReq.onerror = () => {
              clearTimeout(timer);
              try {
                db.close();
              } catch (_c) {}
              done("");
            };
          } catch (_err) {
            clearTimeout(timer);
            done("");
          }
        };
      } catch (_err) {
        clearTimeout(timer);
        done("");
      }
    });
  }

  function detectCurrentModeFromDOM() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const urlMode = String(params.get("mode") || "").trim().toLowerCase();
      const pathname = String(window.location.pathname || "").trim().toLowerCase();
      if (urlMode === "tv" || urlMode === "tv-join" || pathname === "/tv" || pathname === "/tv/") {
        return "taaleelah_tv";
      }
      if (urlMode === "feud-player" || urlMode === "feud-host") return "family_feud";
      if (urlMode === "bara-player") return "bara_salfa";
      if (urlMode === "mafia-player") return "mafia";
      if (urlMode === "quiz-race-player") return "quiz_race";
      if (urlMode === "blitz-player") return "blitz";
      if (urlMode === "mgk-player") return "charades";
      if (urlMode === "audio-player") return "audio_challenge";
      if (urlMode === "player" || urlMode === "remote" || urlMode === "display") return "seen_jeem";

      const isOpen = (id) => {
        const el = document.getElementById(id);
        return Boolean(el && el.classList.contains("open"));
      };

      if (isOpen("family-feud-modal")) return "family_feud";
      if (isOpen("bara-salfa-modal")) return "bara_salfa";
      if (isOpen("mafia-modal")) return "mafia";
      if (isOpen("charades-solo-modal")) return "charades";
      if (isOpen("blitz-modal")) return "blitz";
      if (isOpen("audio-challenge-modal")) return "audio_challenge";
      if (isOpen("quiz-race-modal") || isOpen("tournament-modal")) return "quiz_race";

      const tvJoinEl = document.getElementById("ttv-join-overlay");
      if (tvJoinEl && !tvJoinEl.hidden) return "taaleelah_tv";

      const gameScreen = document.getElementById("game-screen");
      if (gameScreen && gameScreen.classList.contains("active")) return "seen_jeem";

      const sjSetup = document.getElementById("seen-jeem-setup-view");
      if (sjSetup && !sjSetup.hidden) return "seen_jeem";
    } catch (_e) {}
    return "home";
  }

  function normalizeModeKey(rawMode) {
    const clean = String(rawMode || "home").trim().toLowerCase();
    if (MODE_CATALOG[clean]) return clean;
    const aliases = {
      "seen-jeem": "seen_jeem",
      jeopardy: "seen_jeem",
      trivia: "seen_jeem",
      "family-feud": "family_feud",
      "audience-challenge": "family_feud",
      "bara-salfa": "bara_salfa",
      "out-of-loop": "bara_salfa",
      "out-of-the-loop": "bara_salfa",
      mgk: "charades",
      lightning: "blitz",
      "audio-challenge": "audio_challenge",
      "quiz-race": "quiz_race",
      tournament: "quiz_race",
      tv: "taaleelah_tv",
      "taaleelah-tv": "taaleelah_tv"
    };
    return aliases[clean] || "home";
  }

  function pushGA4VersionProperties(appVer, bankVer, emitEvent) {
    try {
      const payload = {
        app_version: appVer || APP_VERSION,
        bank_version: bankVer || "base"
      };
      if (typeof window.gtag === "function") {
        window.gtag("set", "user_properties", payload);
      }
      if (emitEvent && typeof window.trackEvent === "function") {
        window.trackEvent("taaleelah_session_start", {
          ...payload,
          device_type: detectDeviceType()
        });
      }
    } catch (_e) {}
  }

  class LiveAnalyticsTracker {
    constructor() {
      this._started = false;
      this._ready = false;
      this._sdk = null;
      this._db = null;
      this._uid = null;
      this._sessionId = makeSessionId();
      this._device = detectDeviceType();
      this._appVersion = APP_VERSION;
      this._bankVersion = "";
      this._bankVersionRecorded = false;
      this._sessionCounted = false;
      this._completedSessionRecorded = false;
      this._ga4EventSent = false;

      this._currentMode = detectCurrentModeFromDOM();
      this._sessionStartedMs = Date.now();
      this._sessionFlushAnchorMs = Date.now();
      this._modeFlushAnchorMs = Date.now();
      this._totalRecordedSessionSec = 0;
      this._connectedUnsub = null;
      this._domObserver = null;
    }

    async init() {
      if (this._started) return;
      this._started = true;

      this._bindLifecycleHooks();
      this._bindDomModeObserver();

      // قراءة bankVersion من IndexedDB بدون حجب الواجهة
      const cachedManifestVer = await readManifestVersionFromIndexedDB();
      this._bankVersion = cachedManifestVer || "base";

      // إرسال خصائص الإصدار لـ GA4 فوراً
      pushGA4VersionProperties(this._appVersion, this._bankVersion, !this._ga4EventSent);
      this._ga4EventSent = true;

      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (!window.AlMaidanPlatform || typeof window.AlMaidanPlatform.ensureReady !== "function") return;

      try {
        const res = await window.AlMaidanPlatform.ensureReady({ requireAuth: true });
        if (!res || !res.sdk || !res.db || !res.uid) return;
        this._sdk = res.sdk;
        this._db = res.db;
        this._uid = res.uid;
        this._ready = true;

        this._attachPresence();
        this._recordSessionStartCounters();
      } catch (_err) {
        // تتبع صامت — لا يُعطّل أي تجربة لعب في حال عدم توفر الشبكة أو الصلاحيات
      }
    }

    _attachPresence() {
      if (!this._ready || !this._sdk || !this._db) return;
      const { ref, onValue, set, onDisconnect, serverTimestamp } = this._sdk.dbMod;
      if (typeof onDisconnect !== "function" || typeof serverTimestamp !== "function") return;

      const connRef = ref(this._db, ".info/connected");
      const sessionRef = ref(this._db, `analytics/live/${this._sessionId}`);

      try {
        this._connectedUnsub = onValue(connRef, (snap) => {
          if (snap.val() !== true) return;
          const payload = {
            uid: this._uid,
            startedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            currentMode: this._currentMode,
            device: this._device,
            appVersion: this._appVersion,
            bankVersion: this._bankVersion || "base"
          };
          onDisconnect(sessionRef)
            .remove()
            .then(() => set(sessionRef, payload))
            .catch(() => {});
        });
      } catch (_e) {}
    }

    _applyDailyIncrements(updatesMap) {
      if (!this._ready || !this._sdk || !this._db) return;
      const keys = Object.keys(updatesMap || {});
      if (keys.length === 0) return;
      const { ref, update, increment } = this._sdk.dbMod;
      if (typeof increment !== "function") return;

      const dateKey = getJordanDateKey();
      const payload = {};
      keys.forEach((relPath) => {
        const delta = Number(updatesMap[relPath]);
        if (Number.isFinite(delta) && delta > 0) {
          payload[relPath] = increment(Math.round(delta));
        }
      });
      if (Object.keys(payload).length === 0) return;

      try {
        update(ref(this._db, `analytics/daily/${dateKey}`), payload).catch(() => {});
      } catch (_e) {}
    }

    _recordSessionStartCounters() {
      if (this._sessionCounted || !this._ready) return;
      this._sessionCounted = true;

      const todayKey = getJordanDateKey();
      const visitor = getOrCreateVisitorState(todayKey);
      const safeAppVer = toSafeVersionKey(this._appVersion, 32);
      const updates = {
        totalSessions: 1,
        [`appVersions/${safeAppVer}`]: 1
      };
      if (visitor.isNewToday) {
        updates.uniqueVisitors = 1;
      }
      if (this._bankVersion && this._bankVersion !== "base") {
        const safeBankVer = toSafeVersionKey(this._bankVersion, 64);
        updates[`bankVersions/${safeBankVer}`] = 1;
        this._bankVersionRecorded = true;
      }
      if (this._currentMode && this._currentMode !== "home") {
        updates[`modes/${this._currentMode}/plays`] = 1;
      }

      this._applyDailyIncrements(updates);
    }

    updateBankVersion(nextVersion) {
      const clean = String(nextVersion || "").trim();
      if (!clean || clean === this._bankVersion) return;
      this._bankVersion = clean;
      pushGA4VersionProperties(this._appVersion, this._bankVersion, false);

      if (!this._ready || !this._sdk || !this._db) return;
      const { ref, update, serverTimestamp } = this._sdk.dbMod;
      try {
        update(ref(this._db, `analytics/live/${this._sessionId}`), {
          bankVersion: this._bankVersion,
          updatedAt: serverTimestamp()
        }).catch(() => {});
      } catch (_e) {}

      if (!this._bankVersionRecorded) {
        this._bankVersionRecorded = true;
        const safeBankVer = toSafeVersionKey(this._bankVersion, 64);
        this._applyDailyIncrements({
          [`bankVersions/${safeBankVer}`]: 1
        });
      }
    }

    setMode(rawMode) {
      const nextMode = normalizeModeKey(rawMode);
      if (nextMode === this._currentMode) return;

      const now = Date.now();
      const prevMode = this._currentMode;
      const modeDeltaSec = Math.min(
        MAX_SINGLE_FLUSH_SEC,
        Math.max(0, Math.round((now - this._modeFlushAnchorMs) / 1000))
      );

      this._currentMode = nextMode;
      this._modeFlushAnchorMs = now;

      if (!this._ready || !this._sdk || !this._db) return;

      const updates = {};
      if (prevMode && prevMode !== "home" && modeDeltaSec >= 2) {
        updates[`modes/${prevMode}/totalDurationSec`] = modeDeltaSec;
      }
      if (nextMode && nextMode !== "home") {
        updates[`modes/${nextMode}/plays`] = 1;
      }
      this._applyDailyIncrements(updates);

      const { ref, update, serverTimestamp } = this._sdk.dbMod;
      try {
        update(ref(this._db, `analytics/live/${this._sessionId}`), {
          currentMode: nextMode,
          updatedAt: serverTimestamp()
        }).catch(() => {});
      } catch (_e) {}
    }

    recordRoundCompleted(rawMode) {
      const modeKey = normalizeModeKey(rawMode || this._currentMode);
      this._flushDurations({ markCompleted: true, modeOverride: modeKey });
    }

    _flushDurations({ markCompleted = false, modeOverride = null } = {}) {
      if (!this._ready) return;
      const now = Date.now();

      const sessionDeltaSec = Math.min(
        MAX_SINGLE_FLUSH_SEC,
        Math.max(0, Math.round((now - this._sessionFlushAnchorMs) / 1000))
      );
      const modeDeltaSec = Math.min(
        MAX_SINGLE_FLUSH_SEC,
        Math.max(0, Math.round((now - this._modeFlushAnchorMs) / 1000))
      );

      // تصفير المرساة فوراً لمنع التكرار عند تتابع visibilitychange ثم pagehide
      this._sessionFlushAnchorMs = now;
      this._modeFlushAnchorMs = now;

      const updates = {};
      if (sessionDeltaSec >= 1) {
        updates.totalDurationSec = sessionDeltaSec;
        this._totalRecordedSessionSec += sessionDeltaSec;
      }

      const activeMode = modeOverride || this._currentMode;
      if (activeMode && activeMode !== "home" && modeDeltaSec >= 1) {
        updates[`modes/${activeMode}/totalDurationSec`] = modeDeltaSec;
      }

      const totalElapsedSec = Math.max(
        this._totalRecordedSessionSec,
        Math.round((now - this._sessionStartedMs) / 1000)
      );
      if (markCompleted && !this._completedSessionRecorded && totalElapsedSec >= 3) {
        this._completedSessionRecorded = true;
        updates.completedSessions = 1;
      }

      this._applyDailyIncrements(updates);
    }

    _bindLifecycleHooks() {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "hidden") {
            this._flushDurations({ markCompleted: true });
          } else if (document.visibilityState === "visible") {
            const now = Date.now();
            this._sessionFlushAnchorMs = now;
            this._modeFlushAnchorMs = now;
          }
        });
      }
      if (typeof window !== "undefined") {
        window.addEventListener("pagehide", () => {
          this._flushDurations({ markCompleted: true });
        });
      }
    }

    _bindDomModeObserver() {
      if (typeof MutationObserver !== "function" || typeof document === "undefined") return;
      const watchIds = [
        "game-screen",
        "seen-jeem-setup-view",
        "game-hub-view",
        "family-feud-modal",
        "bara-salfa-modal",
        "mafia-modal",
        "charades-solo-modal",
        "blitz-modal",
        "audio-challenge-modal",
        "quiz-race-modal",
        "tournament-modal"
      ];

      let debounceTimer = null;
      const syncFromDom = () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          const detected = detectCurrentModeFromDOM();
          if (detected !== this._currentMode) {
            this.setMode(detected);
          }
        }, 120);
      };

      try {
        this._domObserver = new MutationObserver(syncFromDom);
        watchIds.forEach((id) => {
          const el = document.getElementById(id);
          if (el) {
            this._domObserver.observe(el, {
              attributes: true,
              attributeFilter: ["class", "hidden"]
            });
          }
        });
      } catch (_e) {}
    }

    getMeta() {
      return {
        sessionId: this._sessionId,
        appVersion: this._appVersion,
        bankVersion: this._bankVersion || "base",
        device: this._device,
        currentMode: this._currentMode
      };
    }
  }

  const tracker = new LiveAnalyticsTracker();

  window.TaaleelahLiveAnalytics = {
    APP_VERSION,
    MODE_CATALOG,
    getJordanDateKey,
    toSafeVersionKey,
    formatVersionKeyForDisplay,
    init: () => tracker.init(),
    setMode: (modeKey) => tracker.setMode(modeKey),
    updateBankVersion: (ver) => tracker.updateBankVersion(ver),
    recordRoundCompleted: (modeKey) => tracker.recordRoundCompleted(modeKey),
    getMeta: () => tracker.getMeta()
  };

  // تشغيل تلقائي بمجرد تحميل الوحدة بشكل كسول (Non-Blocking)
  tracker.init();
})();
