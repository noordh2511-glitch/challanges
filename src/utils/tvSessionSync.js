/**
 * محرك مزامنة «تعليلة TV» عبر Firebase Realtime Database (/tvSessions/{code})
 * - يدعم مسارين:
 *   1) شاشة التلفزيون (/tv أو ?mode=tv): توليد كود 4 أرقام + QR فوري، أو الانضمام لكود غرفة جاهزة (/tvSessions أو /feudRooms أو /rooms)
 *   2) هاتف المقدم (?pairTV={code} أو زر «عرض على التلفزيون 📺»): ربط الهاتف بالتلفزيون وبث حالة اللعب والمؤثرات الصوتية لحظياً
 * - حماية صارمة للأسرار (Strict Secret Protection): تُفلتر أي إجابات غير مكشوفة أو أدوار سرية أو مرادفات قبل الكتابة إلى Firebase
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const PENDING_PAIR_KEY = "taaleelah_pending_pair_tv_v1";
  const ACTIVE_PAIR_KEY = "taaleelah_active_pair_tv_v1";
  const ALLOWED_SFX_TYPES = new Set(["buzzer", "correct", "wrong", "tick", "win", "reveal"]);
  const ALLOWED_GAME_IDS = new Set(["audience-challenge", "trivia"]);
  const ALLOWED_SCREENS = new Set([
    "lobby",
    "board",
    "question",
    "faceoff",
    "reveal",
    "fast-money",
    "scoreboard",
    "winner"
  ]);
  const FORBIDDEN_SECRET_KEYS = new Set([
    "secretRole",
    "privateRoles",
    "privateIntel",
    "hostPrivate",
    "hostToken",
    "hostPin",
    "aliases",
    "allAnswers",
    "rawAnswer",
    "unrevealedAnswer"
  ]);

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeSessionCode(raw) {
    return String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6);
  }

  function generate4DigitCode() {
    if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return String(1000 + (arr[0] % 9000));
    }
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function buildPairTvUrl(code) {
    const clean = normalizeSessionCode(code);
    try {
      const origin =
        typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)
          ? window.location.origin
          : "https://meedanplay.app";
      return `${origin}/?pairTV=${encodeURIComponent(clean)}`;
    } catch (_err) {
      return `https://meedanplay.app/?pairTV=${encodeURIComponent(clean)}`;
    }
  }

  function stripUndefinedAndSecrets(value, depth = 0) {
    if (depth > 10 || value === undefined) return null;
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      return value.map((item) => stripUndefinedAndSecrets(item, depth + 1));
    }
    const out = {};
    Object.keys(value).forEach((key) => {
      if (FORBIDDEN_SECRET_KEYS.has(key)) return;
      if (value[key] === undefined) return;
      out[key] = stripUndefinedAndSecrets(value[key], depth + 1);
    });
    return out;
  }

  /**
   * تعقيم صارم لـ displayState.payload لمنع تسريب أي إجابة غير مكشوفة أو سر إلى شاشة التلفزيون
   */
  function sanitizeDisplayPayload(gameId, screen, rawPayload) {
    const base = stripUndefinedAndSecrets(rawPayload && typeof rawPayload === "object" ? rawPayload : {});
    if (!base || typeof base !== "object") return {};

    if (gameId === "audience-challenge") {
      if (Array.isArray(base.answers)) {
        base.answers = base.answers.map((ans, idx) => {
          const revealed = Boolean(ans && ans.revealed);
          return {
            rank: Number(ans && ans.rank) || idx + 1,
            revealed,
            text: revealed && ans && ans.text ? String(ans.text) : null,
            points: revealed && ans && Number.isFinite(Number(ans.points)) ? Number(ans.points) : null
          };
        });
      }
      if (base.fastMoney && typeof base.fastMoney === "object") {
        const fm = { ...base.fastMoney };
        if (Array.isArray(fm.questions)) {
          fm.questions = fm.questions.map((q, idx) => ({
            id: String((q && q.id) || `fm_${idx + 1}`),
            question: String((q && q.question) || "")
          }));
        }
        const hideP1 = fm.subPhase === "p2";
        if (Array.isArray(fm.p1Answers)) {
          fm.p1Answers = fm.p1Answers.map((a) => {
            const revealed = Boolean(!hideP1 && a && a.revealed);
            return {
              filled: Boolean(a && a.filled),
              revealed,
              text: revealed && a && a.text ? String(a.text) : null,
              points: revealed && a && Number.isFinite(Number(a.points)) ? Number(a.points) : null
            };
          });
        }
        if (Array.isArray(fm.p2Answers)) {
          fm.p2Answers = fm.p2Answers.map((a) => {
            const revealed = Boolean(a && a.revealed);
            return {
              filled: Boolean(a && a.filled),
              revealed,
              text: revealed && a && a.text ? String(a.text) : null,
              points: revealed && a && Number.isFinite(Number(a.points)) ? Number(a.points) : null
            };
          });
        }
        base.fastMoney = fm;
      }
    }

    if (gameId === "trivia") {
      const sanitizeQuestionObj = (qv) => {
        if (!qv || typeof qv !== "object") return null;
        const allowAnswer = Boolean(qv.answerRevealed || screen === "reveal");
        const allowHint = Boolean(qv.hintRevealed);
        const cleanQ = { ...qv };
        delete cleanQ.answer;
        delete cleanQ.explanation;
        delete cleanQ.hint;
        cleanQ.answerRevealed = allowAnswer;
        cleanQ.hintRevealed = allowHint;
        cleanQ.answerText = allowAnswer && qv.answerText ? String(qv.answerText) : null;
        cleanQ.explanationText = allowAnswer && qv.explanationText ? String(qv.explanationText) : null;
        cleanQ.answerImage = allowAnswer && qv.answerImage ? String(qv.answerImage) : null;
        cleanQ.hintText = allowHint && qv.hintText ? String(qv.hintText) : null;
        return cleanQ;
      };

      if (base.questionView) {
        base.questionView = sanitizeQuestionObj(base.questionView);
      }
      if (screen === "question" || screen === "reveal") {
        const allowAnswer = Boolean(base.answerRevealed || screen === "reveal");
        const allowHint = Boolean(base.hintRevealed);
        delete base.answer;
        delete base.explanation;
        delete base.hint;
        if ("answerText" in base) base.answerText = allowAnswer && base.answerText ? String(base.answerText) : null;
        if ("explanationText" in base) base.explanationText = allowAnswer && base.explanationText ? String(base.explanationText) : null;
        if ("answerImage" in base) base.answerImage = allowAnswer && base.answerImage ? String(base.answerImage) : null;
        if ("hintText" in base) base.hintText = allowHint && base.hintText ? String(base.hintText) : null;
      }
    }

    return base;
  }

  function mapFeudPublicToTvSession(code, pub) {
    if (!pub || typeof pub !== "object") {
      return {
        code,
        status: "waiting",
        gameId: "audience-challenge",
        hostName: "غرفة تحدي الجمهور",
        updatedAt: Date.now(),
        sfx: null,
        displayState: { screen: "lobby", payload: { roomCode: code } }
      };
    }
    const phase = String(pub.phase || "setup");
    let screen = "lobby";
    if (phase === "faceoff" || phase === "play_or_pass") screen = "faceoff";
    else if (phase === "board" || phase === "steal" || phase === "round_end") screen = "board";
    else if (phase === "fast_money") screen = "fast-money";
    else if (phase === "game_over") screen = "winner";

    return {
      code,
      status: screen === "lobby" ? "paired" : "playing",
      gameId: "audience-challenge",
      hostName: `غرفة ${code}`,
      updatedAt: Number(pub.updatedAt) || Date.now(),
      sfx: null,
      displayState: {
        screen,
        payload: sanitizeDisplayPayload("audience-challenge", screen, pub)
      }
    };
  }

  function mapTriviaPublicToTvSession(code, pub) {
    if (!pub || typeof pub !== "object") {
      return {
        code,
        status: "waiting",
        gameId: "trivia",
        hostName: "التحدي الثقافي",
        updatedAt: Date.now(),
        sfx: null,
        displayState: { screen: "lobby", payload: { roomCode: code } }
      };
    }
    const rawScreen = String(pub.screen || "setup");
    let screen = "lobby";
    if (rawScreen === "board") screen = "board";
    else if (rawScreen === "question") {
      screen = pub.questionView && pub.questionView.answerRevealed ? "reveal" : "question";
    } else if (rawScreen === "winner") screen = "winner";

    return {
      code,
      status: screen === "lobby" ? "paired" : "playing",
      gameId: "trivia",
      hostName: `غرفة ${code}`,
      updatedAt: Number(pub.updatedAt) || Date.now(),
      sfx: null,
      displayState: {
        screen,
        payload: sanitizeDisplayPayload("trivia", screen, pub)
      }
    };
  }

  class TaaleelahTvSyncEngine {
    constructor() {
      this._sdk = null;
      this._app = null;
      this._db = null;
      this._auth = null;

      // حالة شاشة التلفزيون (Receiver)
      this._tvCode = "";
      this._tvUnsubs = [];
      this._tvSourceMode = "tvSessions"; // "tvSessions" | "feudRooms" | "rooms"

      // حالة هاتف المقدم (Host Sender)
      this._pairedCode = "";
      this._pairedHostName = "";
      this._pairedGameId = null;
      this._lastDisplaySig = "";
      this._phoneListeners = [];
      this._pairModalEl = null;

      // استرجاع أي كود ربط نشط في الجلسة (مثلاً عند التبديل بين الشاشات)
      try {
        const saved = sessionStorage.getItem(ACTIVE_PAIR_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.code) {
            this._pairedCode = normalizeSessionCode(parsed.code);
            this._pairedHostName = String(parsed.hostName || "").trim();
            this._pairedGameId = ALLOWED_GAME_IDS.has(parsed.gameId) ? parsed.gameId : null;
          }
        }
      } catch (_err) {}
    }

    isConfigured() {
      return Boolean(
        typeof window !== "undefined" &&
          window.SeenJeemFirebaseConfig &&
          typeof window.SeenJeemFirebaseConfig.isConfigured === "function" &&
          window.SeenJeemFirebaseConfig.isConfigured()
      );
    }

    _getConfig() {
      if (!this.isConfigured()) return null;
      return window.SeenJeemFirebaseConfig.getConfig();
    }

    async _loadSdk() {
      if (this._sdk) return this._sdk;
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, dbMod, authMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-database.js`),
        import(`${base}/firebase-auth.js`)
      ]);
      this._sdk = { appMod, dbMod, authMod };
      return this._sdk;
    }

    async _ensureDb({ requireAuth = false } = {}) {
      const cfg = this._getConfig();
      if (!cfg) {
        throw new Error("إعدادات Firebase غير متوفرة حالياً.");
      }
      const sdk = await this._loadSdk();
      if (!this._app) {
        const existing = sdk.appMod.getApps().find((a) => a.name === "taaleelah-tv-sync");
        this._app = existing || sdk.appMod.initializeApp(cfg, "taaleelah-tv-sync");
      }
      if (!this._db) {
        this._db = sdk.dbMod.getDatabase(this._app);
      }
      if (requireAuth) {
        if (!this._auth) {
          this._auth = sdk.authMod.getAuth(this._app);
        }
        if (!this._auth.currentUser) {
          try {
            await sdk.authMod.signInAnonymously(this._auth);
          } catch (_e) {}
        }
      }
      return { sdk, db: this._db };
    }

    /* =========================================================
       واجهة شاشة التلفزيون (TV Display Side)
       ========================================================= */
    disconnectTv() {
      this._tvUnsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_err) {}
      });
      this._tvUnsubs = [];
      this._tvCode = "";
      this._tvSourceMode = "tvSessions";
    }

    getTvCode() {
      return this._tvCode;
    }

    async createTvSession({ onSessionUpdate = null, onConnectionState = null } = {}) {
      this.disconnectTv();
      const { sdk, db } = await this._ensureDb({ requireAuth: false });
      const { ref, get, set, onValue, onDisconnect } = sdk.dbMod;

      let chosenCode = "";
      const now = Date.now();
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generate4DigitCode();
        const snap = await get(ref(db, `tvSessions/${candidate}`));
        if (!snap.exists()) {
          chosenCode = candidate;
          break;
        }
        const existing = snap.val() || {};
        const ageMs = now - (Number(existing.updatedAt || existing.createdAt) || 0);
        if (existing.status === "ended" || ageMs > 6 * 60 * 60 * 1000) {
          chosenCode = candidate;
          break;
        }
      }
      if (!chosenCode) chosenCode = generate4DigitCode();

      const sessionRef = ref(db, `tvSessions/${chosenCode}`);
      const initialDoc = {
        code: chosenCode,
        status: "waiting",
        gameId: null,
        hostName: "",
        createdAt: now,
        updatedAt: now,
        sfx: null,
        displayState: {
          screen: "lobby",
          payload: {}
        }
      };

      await set(sessionRef, initialDoc);
      try {
        onDisconnect(ref(db, `tvSessions/${chosenCode}/status`)).set("ended");
      } catch (_err) {}

      this._tvCode = chosenCode;
      this._tvSourceMode = "tvSessions";

      const unsubSession = onValue(sessionRef, (snap) => {
        const data = snap.val();
        if (typeof onSessionUpdate === "function") {
          onSessionUpdate(data || initialDoc, { source: "tvSessions" });
        }
      });
      const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
        if (typeof onConnectionState === "function") {
          onConnectionState(Boolean(snap.val()));
        }
      });

      this._tvUnsubs.push(unsubSession, unsubConn);
      return {
        code: chosenCode,
        pairUrl: buildPairTvUrl(chosenCode),
        session: initialDoc
      };
    }

    async attachTvToExistingCode(rawCode, { onSessionUpdate = null, onConnectionState = null } = {}) {
      const code = normalizeSessionCode(rawCode);
      if (code.length < 4) {
        throw new Error("يرجى إدخال كود غرفة مكوّن من 4 إلى 6 أحرف أو أرقام.");
      }

      this.disconnectTv();
      const { sdk, db } = await this._ensureDb({ requireAuth: false });
      const { ref, get, set, onValue } = sdk.dbMod;

      // 1) تحقق أولاً من وجود جلسة في /tvSessions/{code}
      const tvRef = ref(db, `tvSessions/${code}`);
      const tvSnap = await get(tvRef);
      if (tvSnap.exists()) {
        this._tvCode = code;
        this._tvSourceMode = "tvSessions";
        const unsub = onValue(tvRef, (snap) => {
          if (typeof onSessionUpdate === "function") {
            onSessionUpdate(snap.val(), { source: "tvSessions" });
          }
        });
        const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
          if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
        });
        this._tvUnsubs.push(unsub, unsubConn);
        return { code, source: "tvSessions", pairUrl: buildPairTvUrl(code) };
      }

      // 2) تحقق من وجود غرفة «تحدي الجمهور» جاهزة (/feudRooms/{code}/publicState) أو «التحدي الثقافي» (/rooms/{code}/publicState)
      try {
        await this._ensureDb({ requireAuth: true });
        const feudPubRef = ref(db, `feudRooms/${code}/publicState`);
        const feudSnap = await get(feudPubRef);
        if (feudSnap.exists()) {
          this._tvCode = code;
          this._tvSourceMode = "feudRooms";
          let prevSig = { buzzTs: 0, strikes: 0, revealedCount: 0, phase: "" };
          const unsubFeud = onValue(feudPubRef, (snap) => {
            const pub = snap.val();
            const mapped = mapFeudPublicToTvSession(code, pub);
            if (pub && typeof pub === "object") {
              const buzzTs = Number(pub.buzzWinner && pub.buzzWinner.ts) || 0;
              const strikes = Number(pub.strikes) || 0;
              const revealedCount = Array.isArray(pub.answers)
                ? pub.answers.filter((a) => a && a.revealed).length
                : 0;
              if (buzzTs && buzzTs !== prevSig.buzzTs) {
                mapped.sfx = { type: "buzzer", ts: Date.now() };
              } else if (strikes > prevSig.strikes) {
                mapped.sfx = { type: "wrong", ts: Date.now() };
              } else if (revealedCount > prevSig.revealedCount) {
                mapped.sfx = { type: "correct", ts: Date.now() };
              } else if (pub.phase === "game_over" && prevSig.phase !== "game_over") {
                mapped.sfx = { type: "win", ts: Date.now() };
              }
              prevSig = { buzzTs, strikes, revealedCount, phase: String(pub.phase || "") };
            }
            if (typeof onSessionUpdate === "function") {
              onSessionUpdate(mapped, { source: "feudRooms" });
            }
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
          });
          this._tvUnsubs.push(unsubFeud, unsubConn);
          return { code, source: "feudRooms", pairUrl: buildPairTvUrl(code) };
        }

        const triviaPubRef = ref(db, `rooms/${code}/publicState`);
        const triviaSnap = await get(triviaPubRef);
        if (triviaSnap.exists()) {
          this._tvCode = code;
          this._tvSourceMode = "rooms";
          const unsubTrivia = onValue(triviaPubRef, (snap) => {
            const mapped = mapTriviaPublicToTvSession(code, snap.val());
            if (typeof onSessionUpdate === "function") {
              onSessionUpdate(mapped, { source: "rooms" });
            }
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
          });
          this._tvUnsubs.push(unsubTrivia, unsubConn);
          return { code, source: "rooms", pairUrl: buildPairTvUrl(code) };
        }
      } catch (_err) {
        // إذا تعذّر فحص الغرف المؤمّنة، ننشئ/نفتح جلسة tvSessions بهذا الكود
      }

      // 3) إنشاء جلسة انتظار في /tvSessions/{code} لكي يرتبط بها الهاتف فوراً
      const now = Date.now();
      const waitingDoc = {
        code,
        status: "waiting",
        gameId: null,
        hostName: "",
        createdAt: now,
        updatedAt: now,
        sfx: null,
        displayState: { screen: "lobby", payload: {} }
      };
      await set(tvRef, waitingDoc);
      this._tvCode = code;
      this._tvSourceMode = "tvSessions";
      const unsub = onValue(tvRef, (snap) => {
        if (typeof onSessionUpdate === "function") {
          onSessionUpdate(snap.val() || waitingDoc, { source: "tvSessions" });
        }
      });
      const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
        if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
      });
      this._tvUnsubs.push(unsub, unsubConn);
      return { code, source: "tvSessions", pairUrl: buildPairTvUrl(code) };
    }

    /* =========================================================
       واجهة هاتف المقدم (Phone Host Pairing & Broadcast Side)
       ========================================================= */
    getPendingPairCode() {
      try {
        if (window.__TAALEELAH_INITIAL_PAIR_TV__) {
          return normalizeSessionCode(window.__TAALEELAH_INITIAL_PAIR_TV__);
        }
        const sp = new URLSearchParams(window.location.search || "");
        const fromUrl = normalizeSessionCode(sp.get("pairTV") || sp.get("pairtv") || "");
        if (fromUrl) return fromUrl;
        return normalizeSessionCode(sessionStorage.getItem(PENDING_PAIR_KEY) || "");
      } catch (_err) {
        return "";
      }
    }

    clearPendingPairCode() {
      try {
        window.__TAALEELAH_INITIAL_PAIR_TV__ = "";
        sessionStorage.removeItem(PENDING_PAIR_KEY);
      } catch (_err) {}
    }

    isPaired() {
      return Boolean(this._pairedCode);
    }

    getPairedState() {
      return {
        paired: Boolean(this._pairedCode),
        code: this._pairedCode,
        hostName: this._pairedHostName,
        gameId: this._pairedGameId
      };
    }

    onPairingChange(fn) {
      if (typeof fn === "function") {
        this._phoneListeners.push(fn);
      }
    }

    _notifyPairingChange() {
      const st = this.getPairedState();
      try {
        if (st.paired) {
          sessionStorage.setItem(ACTIVE_PAIR_KEY, JSON.stringify(st));
        } else {
          sessionStorage.removeItem(ACTIVE_PAIR_KEY);
        }
      } catch (_err) {}
      this._updateCastTriggerButtons();
      this._phoneListeners.forEach((fn) => {
        try {
          fn(st);
        } catch (_e) {}
      });
    }

    _updateCastTriggerButtons() {
      if (typeof document === "undefined") return;
      const st = this.getPairedState();
      document.querySelectorAll("[data-tv-cast-trigger]").forEach((btn) => {
        btn.classList.toggle("is-tv-paired", st.paired);
        if (st.paired) {
          btn.innerHTML = `<span>📺</span><span>التلفزيون (${escapeHtml(st.code)}) 🟢</span>`;
        } else {
          btn.innerHTML = `<span>📺</span><span>عرض على التلفزيون</span>`;
        }
      });
    }

    _resolveDefaultHostName() {
      try {
        const cs = window.SeenJeemCloudSync && window.SeenJeemCloudSync.getState ? window.SeenJeemCloudSync.getState() : null;
        if (cs && cs.user && cs.user.displayName) return String(cs.user.displayName).trim().slice(0, 40);
      } catch (_err) {}
      return "المقدم";
    }

    async pairPhoneWithTv(rawCode, { hostName = "", gameId = null } = {}) {
      const code = normalizeSessionCode(rawCode);
      if (code.length < 4) {
        throw new Error("يرجى إدخال كود التلفزيون (4 أرقام أو أحرف).");
      }
      const { sdk, db } = await this._ensureDb({ requireAuth: false });
      const { ref, get, set, update } = sdk.dbMod;
      const sessionRef = ref(db, `tvSessions/${code}`);
      const snap = await get(sessionRef);
      const now = Date.now();
      const resolvedHost = String(hostName || this._resolveDefaultHostName()).trim().slice(0, 44) || "المقدم";
      const resolvedGameId = ALLOWED_GAME_IDS.has(gameId) ? gameId : null;

      if (snap.exists()) {
        await update(sessionRef, {
          code,
          status: "paired",
          hostName: resolvedHost,
          gameId: resolvedGameId,
          updatedAt: now,
          sfx: { type: "correct", ts: now },
          displayState: {
            screen: "lobby",
            payload: {
              hostName: resolvedHost,
              gameId: resolvedGameId,
              pairedAt: now
            }
          }
        });
      } else {
        await set(sessionRef, {
          code,
          status: "paired",
          hostName: resolvedHost,
          gameId: resolvedGameId,
          createdAt: now,
          updatedAt: now,
          sfx: { type: "correct", ts: now },
          displayState: {
            screen: "lobby",
            payload: {
              hostName: resolvedHost,
              gameId: resolvedGameId,
              pairedAt: now
            }
          }
        });
      }

      this._pairedCode = code;
      this._pairedHostName = resolvedHost;
      this._pairedGameId = resolvedGameId;
      this._lastDisplaySig = "";
      this.clearPendingPairCode();
      this._notifyPairingChange();
      return this.getPairedState();
    }

    async publishDisplayState({ gameId, screen, payload = {}, status = "playing" } = {}) {
      if (!this._pairedCode) return false;
      const safeGameId = ALLOWED_GAME_IDS.has(gameId) ? gameId : this._pairedGameId;
      const safeScreen = ALLOWED_SCREENS.has(screen) ? screen : "lobby";
      const safePayload = sanitizeDisplayPayload(safeGameId, safeScreen, payload);
      const nextStatus = status === "paired" || status === "waiting" || status === "ended" ? status : "playing";

      const sig = JSON.stringify({ gameId: safeGameId, screen: safeScreen, status: nextStatus, payload: safePayload });
      if (sig === this._lastDisplaySig) return true;
      this._lastDisplaySig = sig;
      this._pairedGameId = safeGameId;

      try {
        const { sdk, db } = await this._ensureDb({ requireAuth: false });
        const { ref, update } = sdk.dbMod;
        await update(ref(db, `tvSessions/${this._pairedCode}`), {
          code: this._pairedCode,
          status: nextStatus,
          gameId: safeGameId,
          hostName: this._pairedHostName || this._resolveDefaultHostName(),
          updatedAt: Date.now(),
          displayState: {
            screen: safeScreen,
            payload: safePayload
          }
        });
        return true;
      } catch (_err) {
        return false;
      }
    }

    async triggerSfx(type) {
      if (!this._pairedCode || !ALLOWED_SFX_TYPES.has(type)) return false;
      try {
        const { sdk, db } = await this._ensureDb({ requireAuth: false });
        const { ref, set } = sdk.dbMod;
        await set(ref(db, `tvSessions/${this._pairedCode}/sfx`), {
          type,
          ts: Date.now()
        });
        return true;
      } catch (_err) {
        return false;
      }
    }

    async unpairPhone() {
      const prevCode = this._pairedCode;
      this._pairedCode = "";
      this._pairedGameId = null;
      this._lastDisplaySig = "";
      this._notifyPairingChange();
      if (!prevCode) return;
      try {
        const { sdk, db } = await this._ensureDb({ requireAuth: false });
        const { ref, update } = sdk.dbMod;
        await update(ref(db, `tvSessions/${prevCode}`), {
          code: prevCode,
          status: "waiting",
          gameId: null,
          hostName: "",
          updatedAt: Date.now(),
          displayState: { screen: "lobby", payload: {} }
        });
      } catch (_err) {}
    }

    /* =========================================================
       نافذة ربط الهاتف بالتلفزيون (Phone Host Pairing Modal)
       ========================================================= */
    _toast(msg, kind = "info") {
      try {
        if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
          window.SeenJeemHostBridge.showToast(msg, kind);
        }
      } catch (_err) {}
    }

    _ensurePairModal() {
      if (this._pairModalEl && document.body.contains(this._pairModalEl)) return this._pairModalEl;
      const overlay = document.createElement("div");
      overlay.id = "taaleelah-tv-pair-modal";
      overlay.className = "modal-overlay tv-pair-modal-overlay";
      overlay.style.zIndex = "19999";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-hidden", "true");
      overlay.innerHTML = `<div class="modal-card tv-pair-modal-card" id="taaleelah-tv-pair-card"></div>`;
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) this.closePairModal();
      });
      document.body.appendChild(overlay);
      this._pairModalEl = overlay;
      return overlay;
    }

    closePairModal() {
      if (!this._pairModalEl) return;
      this._pairModalEl.classList.remove("open");
      this._pairModalEl.setAttribute("aria-hidden", "true");
    }

    openPairModal({ prefillCode = "", defaultGameId = null, autoPair = false } = {}) {
      const overlay = this._ensurePairModal();
      const card = document.getElementById("taaleelah-tv-pair-card");
      if (!card) return;

      const initialCode = normalizeSessionCode(prefillCode || this._pairedCode || this.getPendingPairCode());
      const renderModal = (feedback = "", kind = "info", busy = false) => {
        const st = this.getPairedState();
        card.innerHTML = `
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>📺</span> ربط شاشة التلفزيون (تعليلة TV)</h2>
              <p class="bank-sources-summary">اعرض اللوحة والأسئلة والمؤثرات الصوتية على التلفزيون بينما تتحكم بكل شيء من هاتفك.</p>
            </div>
            <button type="button" id="btn-close-tv-pair-modal" class="btn btn-secondary btn-xs">✕ إغلاق</button>
          </div>
          <div class="tv-pair-modal-body">
            ${
              st.paired
                ? `
                  <div class="tv-pair-connected-banner" role="status">
                    <div class="tv-pair-connected-dot">🟢</div>
                    <div>
                      <strong>متصل بالتلفزيون: ${escapeHtml(st.code)}</strong>
                      <span>كل خطوة في اللعب ستظهر مباشرة على التلفزيون بدون كشف الإجابات السرية.</span>
                    </div>
                  </div>
                  <div class="tv-pair-game-picker">
                    <p class="tv-pair-picker-label">التبديل أو البث المباشر على التلفزيون:</p>
                    <div class="tv-pair-game-btns">
                      <button type="button" id="btn-tv-pair-launch-feud" class="btn btn-amber btn-sm">
                        🎤 تحدي الجمهور
                      </button>
                      <button type="button" id="btn-tv-pair-launch-trivia" class="btn btn-primary btn-sm">
                        🎯 التحدي الثقافي (سين جيم)
                      </button>
                    </div>
                  </div>
                  <div class="tv-pair-actions-row">
                    <button type="button" id="btn-tv-pair-open-tv" class="btn btn-gold-outline btn-sm">📺 فتح شاشة العرض (TV)</button>
                    <button type="button" id="btn-tv-pair-test-sfx" class="btn btn-secondary btn-sm">🔊 اختبار الصوت</button>
                    <button type="button" id="btn-tv-pair-disconnect" class="btn btn-danger-outline btn-sm">🔌 فصل الربط</button>
                  </div>
                `
                : `
                  <div class="tv-pair-steps-note">
                    افتح <strong>meedanplay.app/tv</strong> على التلفزيون الذكي، ثم أدخل الكود المكوّن من 4 أرقام الظاهر على الشاشة:
                  </div>
                  <div class="tv-pair-input-group">
                    <label for="tv-pair-code-input" class="ff-label">🔑 كود التلفزيون (4 أرقام أو كود الغرفة):</label>
                    <input
                      type="text"
                      id="tv-pair-code-input"
                      class="text-input ff-code-input"
                      maxlength="6"
                      value="${escapeHtml(initialCode)}"
                      placeholder="4829"
                      inputmode="text"
                      autocomplete="off"
                      autocapitalize="characters"
                    />
                  </div>
                  <div class="tv-pair-actions-row">
                    <button type="button" id="btn-tv-pair-connect" class="btn btn-primary btn-lg" ${busy ? "disabled" : ""}>
                      ${busy ? "⏳ جاري الربط..." : "📺 ربط الآن"}
                    </button>
                    <button type="button" id="btn-tv-pair-open-tv" class="btn btn-gold-outline btn-sm">
                      ↗️ فتح شاشة العرض (TV)
                    </button>
                  </div>
                `
            }
            ${feedback ? `<div class="wireless-feedback-box is-${escapeHtml(kind)}" role="alert">${escapeHtml(feedback)}</div>` : ""}
          </div>
        `;

        const closeBtn = document.getElementById("btn-close-tv-pair-modal");
        if (closeBtn) closeBtn.addEventListener("click", () => this.closePairModal());

        const openTvBtn = document.getElementById("btn-tv-pair-open-tv");
        if (openTvBtn) {
          openTvBtn.addEventListener("click", () => {
            const origin =
              window.location && /^https?:$/i.test(window.location.protocol)
                ? window.location.origin
                : "https://meedanplay.app";
            const opened = window.open(`${origin}/?mode=tv`, "_blank", "noopener");
            if (!opened) {
              this._toast("⚠️ يرجى السماح بفتح النوافذ المنبثقة لفتح شاشة العرض (TV).", "warning");
            }
          });
        }

        const connectBtn = document.getElementById("btn-tv-pair-connect");
        const codeInp = document.getElementById("tv-pair-code-input");
        const doPair = async (codeOverride = null) => {
          const codeVal = normalizeSessionCode(codeOverride || (codeInp ? codeInp.value : initialCode));
          if (codeVal.length < 4) {
            const errMsg = "يرجى إدخال كود تلفزيون صحيح مكوّن من 4 أرقام أو أحرف.";
            this._toast(`⚠️ ${errMsg}`, "warning");
            renderModal(`⚠️ ${errMsg}`, "warning", false);
            return;
          }
          renderModal("⏳ جاري ربط هاتفك بشاشة التلفزيون...", "info", true);
          try {
            await this.pairPhoneWithTv(codeVal, { gameId: defaultGameId });
            const okMsg = `تم الربط بنجاح مع التلفزيون: ${codeVal}`;
            this._toast(`📺 ${okMsg}`, "success");
            renderModal(`✅ ${okMsg}`, "success", false);
            // بث فوري للحالة الحالية (لوحة/سؤال التحدي الثقافي أو تحدي الجمهور)
            if (window.SeenJeemFamilyFeud && window.SeenJeemFamilyFeud.isOpen()) {
              window.SeenJeemFamilyFeud._syncPublicState();
            } else if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
              window.SeenJeemHostBridge.broadcastTV();
            }
          } catch (err) {
            const errText = (err && err.message) || "تعذّر الربط بالتلفزيون — تحقق من الاتصال أو كود التلفزيون.";
            this._toast(`❌ ${errText}`, "error");
            renderModal(`❌ ${errText}`, "error", false);
          }
        };

        if (connectBtn) connectBtn.addEventListener("click", () => doPair());
        if (codeInp) {
          codeInp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              doPair();
            }
          });
        }

        const feudBtn = document.getElementById("btn-tv-pair-launch-feud");
        if (feudBtn) {
          feudBtn.addEventListener("click", () => {
            this.closePairModal();
            if (window.SeenJeemFamilyFeud && typeof window.SeenJeemFamilyFeud.open === "function") {
              window.SeenJeemFamilyFeud.open();
              window.SeenJeemFamilyFeud._syncPublicState();
            }
          });
        }

        const triviaBtn = document.getElementById("btn-tv-pair-launch-trivia");
        if (triviaBtn) {
          triviaBtn.addEventListener("click", () => {
            this.closePairModal();
            const gs = document.getElementById("game-screen");
            if (gs && gs.classList.contains("active")) {
              if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
                window.SeenJeemHostBridge.broadcastTV();
              }
              return;
            }
            if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openTriviaSetup === "function") {
              window.SeenJeemHostBridge.openTriviaSetup();
            }
            this.publishDisplayState({
              gameId: "trivia",
              screen: "lobby",
              status: "paired",
              payload: { gameTitle: "التحدي الثقافي (سين جيم)", hostName: this._pairedHostName }
            });
          });
        }

        const testSfxBtn = document.getElementById("btn-tv-pair-test-sfx");
        if (testSfxBtn) {
          testSfxBtn.addEventListener("click", async () => {
            await this.triggerSfx("buzzer");
            renderModal("🔊 تم إرسال مؤثر صوتي تجريبي إلى التلفزيون!", "info", false);
          });
        }

        const discBtn = document.getElementById("btn-tv-pair-disconnect");
        if (discBtn) {
          discBtn.addEventListener("click", async () => {
            await this.unpairPhone();
            this._toast("🔌 تم فصل الربط عن التلفزيون.", "info");
            renderModal("🔌 تم فصل التلفزيون بنجاح.", "info", false);
          });
        }

        return { doPair };
      };

      overlay.classList.add("open");
      overlay.setAttribute("aria-hidden", "false");
      const { doPair } = renderModal();
      if (autoPair && initialCode.length >= 4 && !this.isPaired()) {
        doPair(initialCode);
      } else if (!this.isPaired()) {
        const inp = document.getElementById("tv-pair-code-input");
        if (inp) setTimeout(() => inp.focus(), 60);
      }
    }
  }

  const engine = new TaaleelahTvSyncEngine();
  engine.generate4DigitCode = generate4DigitCode;
  engine.buildPairTvUrl = buildPairTvUrl;
  engine.normalizeSessionCode = normalizeSessionCode;
  engine.sanitizeDisplayPayload = sanitizeDisplayPayload;
  engine.mapFeudPublicToTvSession = mapFeudPublicToTvSession;
  engine.mapTriviaPublicToTvSession = mapTriviaPublicToTvSession;

  // ربط تفويض نقر عام لجميع أزرار «عرض على التلفزيون» لضمان الاستجابة الفورية دائماً
  if (typeof document !== "undefined") {
    document.addEventListener("click", (ev) => {
      const trigger = ev.target && ev.target.closest ? ev.target.closest("[data-tv-cast-trigger]") : null;
      if (!trigger) return;
      ev.preventDefault();
      ev.stopPropagation();
      const defaultGameId = trigger.getAttribute("data-tv-cast-trigger") || null;
      engine.openPairModal({ defaultGameId });
    });
  }

  window.TaaleelahTvSync = engine;
})();
