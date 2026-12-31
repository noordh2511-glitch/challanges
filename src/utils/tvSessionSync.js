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
  const ALLOWED_SFX_TYPES = new Set([
    "buzzer",
    "correct",
    "wrong",
    "tick",
    "win",
    "reveal",
    "mafia-night",
    "mafia-morning",
    "mafia-elim",
    "mafia-vote",
    "applause",
    "drumroll",
    "sad_trombone",
    "fanfare"
  ]);
  const SFX_TYPES = ALLOWED_SFX_TYPES;
  const ALLOWED_GAME_IDS = new Set(["audience-challenge", "trivia", "mafia"]);
  const ALLOWED_SCREENS = new Set([
    "lobby",
    "board",
    "question",
    "faceoff",
    "reveal",
    "fast-money",
    "scoreboard",
    "winner",
    "mafia-lobby",
    "mafia-night",
    "mafia-morning",
    "mafia-day",
    "mafia-voting",
    "mafia-winner"
  ]);
  const FORBIDDEN_SECRET_KEYS = new Set([
    "secretRole",
    "secretRoles",
    "_secretRoles",
    "privateRoles",
    "privateIntel",
    "_privateIntel",
    "nightActions",
    "_nightActions",
    "roleMap",
    "teammates",
    "mafiaTeammates",
    "mafiaPicks",
    "mafiaTarget",
    "mafiaTargetUid",
    "doctorTarget",
    "doctorTargetUid",
    "doctorUid",
    "detectiveUid",
    "detectiveResult",
    "investigationResult",
    "investigations",
    "lookoutUid",
    "lookoutTargetUid",
    "lookoutResult",
    "lookoutReports",
    "bodyguardUid",
    "bodyguardTargetUid",
    "silencerUid",
    "framerUid",
    "framedUid",
    "serialKillerUid",
    "serialKillerTarget",
    "serialKillerTargetUid",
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
      const toCleanStringList = (raw) => {
        if (Array.isArray(raw)) {
          return raw.map((x) => String(x || "").trim()).filter(Boolean);
        }
        if (raw && typeof raw === "object") {
          return Object.keys(raw)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => String(raw[k] || "").trim())
            .filter(Boolean);
        }
        return [];
      };

      const sanitizeQuestionObj = (qv) => {
        if (!qv || typeof qv !== "object") return null;
        const allowAnswer = Boolean(qv.answerRevealed || screen === "reveal");
        const rawRevealedHints = toCleanStringList(qv.revealedHints || qv.whoAmIRevealedClues);
        const explicitCount = Number.isFinite(Number(qv.revealedHintsCount))
          ? Math.max(0, Math.floor(Number(qv.revealedHintsCount)))
          : rawRevealedHints.length;
        const slicedHints =
          explicitCount > 0
            ? rawRevealedHints.slice(0, explicitCount)
            : [];
        const allowHint = Boolean(qv.hintRevealed || qv.hintShown || slicedHints.length > 0);

        const cleanQ = { ...qv };
        // حذف أي حقول أسرار غير مكشوفة (إجابات أو قوائم تلميحات كاملة)
        delete cleanQ.answer;
        delete cleanQ.explanation;
        delete cleanQ.clues;
        delete cleanQ.hints;

        cleanQ.answerRevealed = allowAnswer;
        cleanQ.hintRevealed = allowHint;
        cleanQ.hintShown = allowHint;
        cleanQ.revealedHintsCount = slicedHints.length > 0 ? slicedHints.length : (allowHint && (qv.hintText || qv.hint) ? 1 : 0);
        cleanQ.revealedHints =
          slicedHints.length > 0
            ? slicedHints
            : allowHint && (qv.hintText || qv.hint)
              ? [String(qv.hintText || qv.hint)]
              : null;
        cleanQ.whoAmIRevealedClues = slicedHints.length > 0 ? slicedHints : null;
        cleanQ.hintUpdatedAt = qv.hintUpdatedAt ? Number(qv.hintUpdatedAt) : null;

        const safeHintSingle =
          allowHint && (qv.hintText || qv.hint)
            ? String(qv.hintText || qv.hint)
            : slicedHints.length > 0
              ? slicedHints[slicedHints.length - 1]
              : null;
        cleanQ.hintText = safeHintSingle;
        cleanQ.hint = safeHintSingle;

        cleanQ.answerText = allowAnswer && qv.answerText ? String(qv.answerText) : null;
        cleanQ.explanationText = allowAnswer && qv.explanationText ? String(qv.explanationText) : null;
        cleanQ.answerImage = allowAnswer && qv.answerImage ? String(qv.answerImage) : null;

        // حماية answerEndTime و revealEndTime للفيديو حتى لحظة كشف الإجابة فقط
        if (!allowAnswer) {
          cleanQ.revealEndTime = null;
          cleanQ.answerEndTime = null;
          if (cleanQ.videoScene && typeof cleanQ.videoScene === "object") {
            cleanQ.videoScene = {
              ...cleanQ.videoScene,
              answerEndTime: null,
              revealEndTime: null,
              hasRevealSegment: false
            };
          }
        }
        return cleanQ;
      };

      if (screen !== "question" && screen !== "reveal") {
        // تنظيف كامل لبيانات السؤال السابق عند العودة للوحة أو شاشة الفوز أو اللوبي
        base.questionView = null;
        base.currentQuestion = null;
        base.revealedHints = null;
        base.revealedHintsCount = 0;
        base.answerRevealed = false;
      } else {
        if (base.questionView) {
          base.questionView = sanitizeQuestionObj(base.questionView);
        }
        if (base.currentQuestion) {
          base.currentQuestion = sanitizeQuestionObj(base.currentQuestion);
        }
        if (!base.questionView && base.currentQuestion) {
          base.questionView = base.currentQuestion;
        }
        if (!base.currentQuestion && base.questionView) {
          base.currentQuestion = base.questionView;
        }
        const allowAnswer = Boolean(base.answerRevealed || screen === "reveal" || (base.questionView && base.questionView.answerRevealed));
        const qvRef = base.questionView || base;
        const topHints = toCleanStringList(qvRef.revealedHints || qvRef.whoAmIRevealedClues || base.revealedHints);
        const allowHint = Boolean(base.hintRevealed || base.hintShown || qvRef.hintShown || topHints.length > 0);
        delete base.answer;
        delete base.explanation;
        delete base.clues;
        delete base.hints;
        base.answerRevealed = allowAnswer;
        base.revealedHintsCount = topHints.length > 0 ? topHints.length : (qvRef.revealedHintsCount || 0);
        base.revealedHints = topHints.length > 0 ? topHints : null;
        if ("answerText" in base) base.answerText = allowAnswer && base.answerText ? String(base.answerText) : null;
        if ("explanationText" in base) base.explanationText = allowAnswer && base.explanationText ? String(base.explanationText) : null;
        if ("answerImage" in base) base.answerImage = allowAnswer && base.answerImage ? String(base.answerImage) : null;
        if ("hintText" in base) base.hintText = allowHint && base.hintText ? String(base.hintText) : null;
        if ("hint" in base) base.hint = allowHint && base.hint ? String(base.hint) : null;
      }
    }

    if (gameId === "mafia") {
      const isGameOver = screen === "mafia-winner";
      const sanitizePlayerEntry = (p) => {
        if (!p || typeof p !== "object") return null;
        const alive = p.alive !== false;
        const isMayor = Boolean(p.isRevealedMayor);
        const cleanBase = {
          uid: String(p.uid || ""),
          name: String(p.name || "لاعب"),
          avatar: String(p.avatar || "👤"),
          color: String(p.color || "#38bdf8"),
          alive,
          isRevealedMayor: isMayor,
          isSilenced: Boolean(p.isSilenced && alive),
          isReady: Boolean(p.isReady),
          hasVoted: Boolean(p.hasVoted),
          votes: Number.isFinite(Number(p.votes)) ? Number(p.votes) : 0,
          eliminatedAtRound: p.eliminatedAtRound ? Number(p.eliminatedAtRound) : null
        };
        if (isGameOver) {
          cleanBase.role = p.role ? String(p.role) : (p.revealedRole && p.revealedRole.role ? String(p.revealedRole.role) : null);
          cleanBase.roleLabel = p.roleLabel ? String(p.roleLabel) : (p.revealedRole && p.revealedRole.label ? String(p.revealedRole.label) : null);
          cleanBase.roleIcon = p.roleIcon ? String(p.roleIcon) : (p.revealedRole && p.revealedRole.icon ? String(p.revealedRole.icon) : null);
          cleanBase.team = p.team ? String(p.team) : null;
          cleanBase.won = Boolean(p.won);
        } else {
          // حماية صارمة: لا يُكشف أي دور سري للاعب حي إطلاقاً (إلا العمدة بعد إعلانه العلني)
          const allowRevealed =
            (!alive && p.revealedRole && typeof p.revealedRole === "object") ||
            (isMayor && p.revealedRole && typeof p.revealedRole === "object" && p.revealedRole.role === "mayor");
          cleanBase.revealedRole = allowRevealed
            ? {
                role: String(p.revealedRole.role || ""),
                label: String(p.revealedRole.label || ""),
                icon: String(p.revealedRole.icon || "🎭")
              }
            : null;
        }
        return cleanBase;
      };

      if (Array.isArray(base.players)) {
        base.players = base.players.map(sanitizePlayerEntry).filter(Boolean);
      }
      if (Array.isArray(base.playersRoster)) {
        base.playersRoster = base.playersRoster.map(sanitizePlayerEntry).filter(Boolean);
      }
      if (!isGameOver) {
        delete base.gameOverData;
        delete base.timeline;
      } else if (base.gameOverData && typeof base.gameOverData === "object") {
        if (Array.isArray(base.gameOverData.players)) {
          base.gameOverData.players = base.gameOverData.players.map(sanitizePlayerEntry).filter(Boolean);
        }
      }
    }

    return base;
  }

  function mapMafiaPublicToTvSession(code, pub) {
    if (!pub || typeof pub !== "object") {
      return {
        code,
        status: "waiting",
        gameId: "mafia",
        hostName: "غرفة المافيا",
        updatedAt: Date.now(),
        sfx: null,
        displayState: { screen: "mafia-lobby", payload: { roomCode: code } }
      };
    }
    const phase = String(pub.phase || "setup");
    let screen = "mafia-lobby";
    if (phase === "night") screen = "mafia-night";
    else if (phase === "dawn_report" || phase === "hunter_revenge") screen = "mafia-morning";
    else if (phase === "day_discussion") screen = "mafia-day";
    else if (phase === "day_voting" || phase === "vote_result") screen = "mafia-voting";
    else if (phase === "game_over") screen = "mafia-winner";

    const mappedPayload = {
      ...pub,
      players: Array.isArray(pub.playersRoster) ? pub.playersRoster : [],
      subPhase: phase
    };

    return {
      code,
      status: phase === "setup" ? "paired" : "playing",
      gameId: "mafia",
      hostName: `غرفة المافيا ${code}`,
      updatedAt: Number(pub.updatedAt) || Date.now(),
      sfx: null,
      displayState: {
        screen,
        payload: sanitizeDisplayPayload("mafia", screen, mappedPayload)
      }
    };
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
      this._tvSourceMode = "tvSessions"; // "tvSessions" | "feudRooms" | "rooms" | "mafiaRooms"
      this._serverTimeOffsetMs = 0;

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

    async _ensureDb({ requireAuth = true } = {}) {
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

    getServerTimeOffsetMs() {
      return Number(this._serverTimeOffsetMs) || 0;
    }

    _watchServerTimeOffset(sdk, db) {
      try {
        const unsubOffset = sdk.dbMod.onValue(sdk.dbMod.ref(db, ".info/serverTimeOffset"), (snap) => {
          const val = snap.val();
          if (typeof val === "number" && Number.isFinite(val)) {
            this._serverTimeOffsetMs = val;
          }
        });
        this._tvUnsubs.push(unsubOffset);
      } catch (_err) {}
    }

    async createTvSession({ onSessionUpdate = null, onConnectionState = null } = {}) {
      this.disconnectTv();
      const { sdk, db } = await this._ensureDb({ requireAuth: true });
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
      const initialTheme =
        window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
          ? window.TaaleelahTheme.getCurrent()
          : "original";
      const initialDoc = {
        code: chosenCode,
        status: "waiting",
        gameId: null,
        hostName: "",
        theme: initialTheme,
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
      this._watchServerTimeOffset(sdk, db);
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
      const { sdk, db } = await this._ensureDb({ requireAuth: true });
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
        this._watchServerTimeOffset(sdk, db);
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
          this._watchServerTimeOffset(sdk, db);
          return { code, source: "rooms", pairUrl: buildPairTvUrl(code) };
        }

        const mafiaPubRef = ref(db, `mafiaRooms/${code}/publicState`);
        const mafiaSnap = await get(mafiaPubRef);
        if (mafiaSnap.exists()) {
          this._tvCode = code;
          this._tvSourceMode = "mafiaRooms";
          let prevPhase = "";
          const unsubMafia = onValue(mafiaPubRef, (snap) => {
            const pub = snap.val();
            const mapped = mapMafiaPublicToTvSession(code, pub);
            if (pub && typeof pub === "object") {
              const nextPhase = String(pub.phase || "");
              if (nextPhase && nextPhase !== prevPhase) {
                if (nextPhase === "night") mapped.sfx = { type: "mafia-night", ts: Date.now() };
                else if (nextPhase === "dawn_report") {
                  const hasElim = Boolean(pub.dawnSummary && pub.dawnSummary.eliminated);
                  mapped.sfx = { type: hasElim ? "mafia-elim" : "mafia-morning", ts: Date.now() };
                } else if (nextPhase === "day_voting") mapped.sfx = { type: "mafia-vote", ts: Date.now() };
                else if (nextPhase === "vote_result") {
                  const hasElim = Boolean(pub.voteResult && pub.voteResult.eliminated);
                  mapped.sfx = { type: hasElim ? "mafia-elim" : "mafia-morning", ts: Date.now() };
                } else if (nextPhase === "game_over") mapped.sfx = { type: "win", ts: Date.now() };
                prevPhase = nextPhase;
              }
            }
            if (typeof onSessionUpdate === "function") {
              onSessionUpdate(mapped, { source: "mafiaRooms" });
            }
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
          });
          this._tvUnsubs.push(unsubMafia, unsubConn);
          this._watchServerTimeOffset(sdk, db);
          return { code, source: "mafiaRooms", pairUrl: buildPairTvUrl(code) };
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
      const { sdk, db } = await this._ensureDb({ requireAuth: true });
      const { ref, get, set, update } = sdk.dbMod;
      const sessionRef = ref(db, `tvSessions/${code}`);
      const snap = await get(sessionRef);
      const now = Date.now();
      const resolvedHost = String(hostName || this._resolveDefaultHostName()).trim().slice(0, 44) || "المقدم";
      const resolvedGameId = ALLOWED_GAME_IDS.has(gameId) ? gameId : null;

      const activeTheme =
        window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
          ? window.TaaleelahTheme.getCurrent()
          : "original";
      if (snap.exists()) {
        await update(sessionRef, {
          code,
          status: "paired",
          hostName: resolvedHost,
          gameId: resolvedGameId,
          theme: activeTheme,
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
          theme: activeTheme,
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
        const { sdk, db } = await this._ensureDb({ requireAuth: true });
        const { ref, update } = sdk.dbMod;
        const activeTheme =
          window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
            ? window.TaaleelahTheme.getCurrent()
            : "original";
        await update(ref(db, `tvSessions/${this._pairedCode}`), {
          code: this._pairedCode,
          status: nextStatus,
          gameId: safeGameId,
          hostName: this._pairedHostName || this._resolveDefaultHostName(),
          theme: activeTheme,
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

    async setSessionTheme(rawTheme) {
      const targetCode = this._pairedCode || this._tvCode;
      if (!targetCode) return false;
      const clean =
        window.TaaleelahTheme && typeof window.TaaleelahTheme.normalize === "function"
          ? window.TaaleelahTheme.normalize(rawTheme)
          : rawTheme === "retro" || rawTheme === "majlis"
            ? rawTheme
            : "original";
      try {
        const { sdk, db } = await this._ensureDb({ requireAuth: true });
        const { ref, update } = sdk.dbMod;
        await update(ref(db, `tvSessions/${targetCode}`), {
          theme: clean,
          updatedAt: Date.now()
        });
        return true;
      } catch (_err) {
        return false;
      }
    }

    async triggerSfx(type) {
      if (!this._pairedCode || !ALLOWED_SFX_TYPES.has(type)) return false;
      try {
        const { sdk, db } = await this._ensureDb({ requireAuth: true });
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
        const { sdk, db } = await this._ensureDb({ requireAuth: true });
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
      let overlay = document.getElementById("taaleelah-tv-pair-modal");
      if (overlay && document.body.contains(overlay)) {
        this._pairModalEl = overlay;
        return overlay;
      }
      overlay = document.createElement("div");
      overlay.id = "taaleelah-tv-pair-modal";
      overlay.className = "tv-pair-modal-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-hidden", "true");
      overlay.style.cssText = [
        "position: fixed",
        "inset: 0",
        "z-index: 2147483647",
        "display: none",
        "align-items: center",
        "justify-content: center",
        "background: rgba(0, 0, 0, 0.78)",
        "backdrop-filter: blur(6px)",
        "-webkit-backdrop-filter: blur(6px)",
        "padding: 16px",
        "pointer-events: auto",
        "direction: rtl",
        "box-sizing: border-box"
      ].join(";");
      overlay.innerHTML = `<div id="taaleelah-tv-pair-card" class="tv-pair-modal-card" style="width:min(540px,96vw);max-height:90dvh;overflow-y:auto;background:linear-gradient(160deg,#0f172a 0%,#090e20 100%);border:2px solid rgba(251,191,36,0.52);border-radius:22px;box-shadow:0 28px 80px rgba(0,0,0,0.8);color:#f8fafc;box-sizing:border-box;"></div>`;
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) this.closePairModal();
      });
      document.body.appendChild(overlay);
      this._pairModalEl = overlay;
      return overlay;
    }

    closePairModal() {
      const overlay = this._pairModalEl || document.getElementById("taaleelah-tv-pair-modal");
      if (!overlay) return;
      overlay.classList.remove("open");
      overlay.style.display = "none";
      overlay.setAttribute("aria-hidden", "true");
    }

    openPairModal({ prefillCode = "", defaultGameId = null, autoPair = false } = {}) {
      const overlay = this._ensurePairModal();
      const card = document.getElementById("taaleelah-tv-pair-card");
      if (!card) return;

      const initialCode = normalizeSessionCode(prefillCode || this._pairedCode || this.getPendingPairCode());
      const renderModal = (feedback = "", kind = "info", busy = false) => {
        const st = this.getPairedState();
        const fbBg =
          kind === "error"
            ? "rgba(239,68,68,0.2);border:1.5px solid #f87171;color:#fecaca"
            : kind === "success"
              ? "rgba(16,185,129,0.2);border:1.5px solid #34d399;color:#a7f3d0"
              : kind === "warning"
                ? "rgba(245,158,11,0.2);border:1.5px solid #fbbf24;color:#fde68a"
                : "rgba(56,189,248,0.16);border:1.5px solid #38bdf8;color:#e0f2fe";

        card.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid rgba(255,255,255,0.1);">
            <div>
              <h2 style="margin:0;font-size:1.15rem;font-weight:900;color:#fff;display:flex;align-items:center;gap:8px;"><span>📺</span> ربط شاشة التلفزيون (تعليلة TV)</h2>
              <p style="margin:4px 0 0;font-size:0.82rem;color:#94a3b8;">اعرض اللوحة والأسئلة على التلفزيون بينما تتحكم بكل شيء من هاتفك.</p>
            </div>
            <button type="button" id="btn-close-tv-pair-modal" aria-label="إغلاق" style="flex-shrink:0;width:36px;height:36px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(30,41,59,0.9);color:#f8fafc;font-size:1rem;font-weight:900;cursor:pointer;">✕</button>
          </div>
          <div style="padding:18px 20px 22px;display:flex;flex-direction:column;gap:14px;">
            ${
              st.paired
                ? `
                  <div role="status" style="display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:14px;background:rgba(16,185,129,0.18);border:1.5px solid #34d399;">
                    <span style="font-size:1.4rem;">🟢</span>
                    <div>
                      <strong style="display:block;color:#ecfdf5;font-size:1rem;">متصل بالتلفزيون: ${escapeHtml(st.code)}</strong>
                      <span style="display:block;color:#a7f3d0;font-size:0.82rem;margin-top:2px;">المزامنة المباشرة نشطة والإجابات السرية محمية بالكامل.</span>
                    </div>
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;">
                    <button type="button" id="btn-tv-pair-launch-feud" class="btn btn-amber btn-sm" style="padding:10px 8px;font-weight:800;cursor:pointer;">
                      🎤 تحدي الجمهور
                    </button>
                    <button type="button" id="btn-tv-pair-launch-trivia" class="btn btn-primary btn-sm" style="padding:10px 8px;font-weight:800;cursor:pointer;">
                      🎯 التحدي الثقافي
                    </button>
                    <button type="button" id="btn-tv-pair-launch-mafia" class="btn btn-secondary btn-sm" style="padding:10px 8px;font-weight:800;cursor:pointer;border:1.5px solid rgba(168,85,247,0.65);background:linear-gradient(135deg,rgba(88,28,135,0.85),rgba(15,23,42,0.95));color:#f3e8ff;">
                      🕶️ المافيا
                    </button>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;">
                    <button type="button" id="btn-tv-pair-open-tv" class="btn btn-gold-outline btn-sm" style="cursor:pointer;">↗️ فتح شاشة العرض (TV)</button>
                    <button type="button" id="btn-tv-pair-test-sfx" class="btn btn-secondary btn-sm" style="cursor:pointer;">🔊 اختبار الصوت</button>
                    <button type="button" id="btn-tv-pair-disconnect" class="btn btn-danger-outline btn-sm" style="cursor:pointer;">🔌 فصل الربط</button>
                  </div>
                `
                : `
                  <div style="padding:11px 14px;border-radius:12px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.34);color:#e0f2fe;font-size:0.88rem;line-height:1.55;text-align:center;">
                    افتح <strong>meedanplay.app/tv</strong> على شاشة التلفزيون، ثم أدخل الكود المكوّن من 4 أرقام:
                  </div>
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    <label for="tv-pair-code-input" style="font-size:0.86rem;font-weight:800;color:#e2e8f0;">🔑 كود التلفزيون (4 أرقام):</label>
                    <input
                      type="text"
                      id="tv-pair-code-input"
                      maxlength="6"
                      value="${escapeHtml(initialCode)}"
                      placeholder="4829"
                      inputmode="numeric"
                      autocomplete="off"
                      autocapitalize="characters"
                      style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:14px;border:2px solid rgba(251,191,36,0.6);background:#020617;color:#fde047;font-size:1.65rem;font-weight:900;letter-spacing:0.35em;text-align:center;direction:ltr;outline:none;"
                    />
                  </div>
                  <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:4px;">
                    <button type="button" id="btn-tv-pair-connect" class="btn btn-primary btn-lg" ${busy ? "disabled" : ""} style="min-width:160px;font-weight:900;cursor:pointer;">
                      ${busy ? "⏳ جاري الربط..." : "📺 ربط الآن"}
                    </button>
                    <button type="button" id="btn-tv-pair-open-tv" class="btn btn-gold-outline btn-sm" style="cursor:pointer;">
                      ↗️ فتح شاشة العرض (TV)
                    </button>
                  </div>
                `
            }
            ${feedback ? `<div role="alert" style="padding:10px 14px;border-radius:12px;font-size:0.88rem;font-weight:800;text-align:center;background:${fbBg};">${escapeHtml(feedback)}</div>` : ""}
          </div>
        `;

        const closeBtn = document.getElementById("btn-close-tv-pair-modal");
        if (closeBtn) closeBtn.addEventListener("click", () => this.closePairModal());

        const openTvBtn = document.getElementById("btn-tv-pair-open-tv");
        if (openTvBtn) {
          openTvBtn.addEventListener("click", () => {
            try {
              const origin =
                window.location && /^https?:$/i.test(window.location.protocol)
                  ? window.location.origin
                  : "https://meedanplay.app";
              const opened = window.open(`${origin}/?mode=tv`, "_blank", "noopener");
              if (!opened) {
                this._toast("⚠️ يرجى السماح بفتح النوافذ المنبثقة لفتح شاشة العرض (TV).", "warning");
              }
            } catch (err) {
              this._toast("❌ تعذّر فتح شاشة العرض التلفزيوني.", "error");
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
            try {
              if (window.SeenJeemMafia && typeof window.SeenJeemMafia.isOpen === "function" && window.SeenJeemMafia.isOpen()) {
                if (typeof window.SeenJeemMafia.publishTvSessionState === "function") {
                  window.SeenJeemMafia.publishTvSessionState({ force: true });
                } else if (typeof window.SeenJeemMafia._syncDisplayAndFirebase === "function") {
                  window.SeenJeemMafia._syncDisplayAndFirebase();
                }
              } else if (window.SeenJeemFamilyFeud && typeof window.SeenJeemFamilyFeud.isOpen === "function" && window.SeenJeemFamilyFeud.isOpen()) {
                window.SeenJeemFamilyFeud._syncPublicState();
              } else if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
                window.SeenJeemHostBridge.broadcastTV();
              }
            } catch (_syncErr) {}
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

        const mafiaBtn = document.getElementById("btn-tv-pair-launch-mafia");
        if (mafiaBtn) {
          mafiaBtn.addEventListener("click", () => {
            this.closePairModal();
            if (window.SeenJeemMafia && typeof window.SeenJeemMafia.open === "function") {
              window.SeenJeemMafia.open();
              if (typeof window.SeenJeemMafia.publishTvSessionState === "function") {
                window.SeenJeemMafia.publishTvSessionState({ force: true });
              }
            }
          });
        }

        const testSfxBtn = document.getElementById("btn-tv-pair-test-sfx");
        if (testSfxBtn) {
          testSfxBtn.addEventListener("click", async () => {
            try {
              await this.triggerSfx("buzzer");
              renderModal("🔊 تم إرسال مؤثر صوتي تجريبي إلى التلفزيون!", "info", false);
            } catch (_e) {
              renderModal("❌ تعذّر إرسال الصوت للتلفزيون.", "error", false);
            }
          });
        }

        const discBtn = document.getElementById("btn-tv-pair-disconnect");
        if (discBtn) {
          discBtn.addEventListener("click", async () => {
            try {
              await this.unpairPhone();
              this._toast("🔌 تم فصل الربط عن التلفزيون.", "info");
              renderModal("🔌 تم فصل التلفزيون بنجاح.", "info", false);
            } catch (_e) {
              renderModal("❌ تعذّر فصل التلفزيون.", "error", false);
            }
          });
        }

        return { doPair };
      };

      overlay.classList.add("open");
      overlay.style.display = "flex";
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
  engine.mapMafiaPublicToTvSession = mapMafiaPublicToTvSession;

  function openTvPairingModal(opts = {}) {
    return engine.openPairModal(opts && typeof opts === "object" ? opts : {});
  }

  /* =========================================================
     قائمة «⚙️ أدوات» العائمة على document.body (z-index: 2147483640; position: fixed)
     لا يمكن قصها أو حجبها بواسطة Stage16x9 transform / overflow: hidden
     ========================================================= */
  function closeGameToolsPopover() {
    const popover = document.getElementById("game-tools-popover");
    const trigger = document.getElementById("btn-game-tools-menu");
    if (popover) {
      popover.hidden = true;
      popover.style.display = "none";
      popover.classList.remove("is-open");
    }
    if (trigger) {
      trigger.setAttribute("aria-expanded", "false");
    }
  }

  function toggleGameToolsPopover(triggerEl) {
    const popover = document.getElementById("game-tools-popover");
    const trigger = triggerEl || document.getElementById("btn-game-tools-menu");
    if (!popover || !trigger) return;

    const currentlyOpen = !popover.hidden && popover.style.display !== "none";
    if (currentlyOpen) {
      closeGameToolsPopover();
      return;
    }

    // نقل القائمة مباشرة إلى document.body لمنع قصّها داخل Stage16x9 (transform / overflow: hidden)
    if (popover.parentElement !== document.body) {
      document.body.appendChild(popover);
    }

    const rect = trigger.getBoundingClientRect();
    const popWidth = Math.min(336, Math.max(260, window.innerWidth - 20));
    const leftPos = Math.max(10, Math.min(rect.left, window.innerWidth - popWidth - 10));
    const topPos = Math.max(10, Math.min(rect.bottom + 8, window.innerHeight - 260));

    popover.style.position = "fixed";
    popover.style.zIndex = "2147483640";
    popover.style.top = `${Math.round(topPos)}px`;
    popover.style.left = `${Math.round(leftPos)}px`;
    popover.style.right = "auto";
    popover.style.width = `${Math.round(popWidth)}px`;
    popover.style.maxHeight = `${Math.max(200, window.innerHeight - Math.round(topPos) - 14)}px`;
    popover.style.overflowY = "auto";
    popover.style.display = "flex";
    popover.style.pointerEvents = "auto";
    popover.hidden = false;
    popover.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
  }

  // تفويض أحداث عام محمي ضد التكرار (Bulletproof Event Delegation)
  if (typeof document !== "undefined" && !window.__TAALEELAH_GLOBAL_ACTIONS_BOUND__) {
    window.__TAALEELAH_GLOBAL_ACTIONS_BOUND__ = true;

    document.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!target || typeof target.closest !== "function") return;

      // 1) زر «عرض على التلفزيون» في أي شاشة (إعداد أو داخل اللعبة)
      const tvTrigger = target.closest('[data-action="open-tv-pair"], [data-tv-cast-trigger]');
      if (tvTrigger) {
        ev.preventDefault();
        ev.stopPropagation();
        closeGameToolsPopover();
        const defaultGameId = tvTrigger.getAttribute("data-tv-cast-trigger") || null;
        openTvPairingModal({ defaultGameId });
        return;
      }

      // 2) زر «⚙️ أدوات» في الشريط العلوي للتحدي الثقافي
      const toolsTrigger = target.closest('[data-action="toggle-game-tools"]');
      if (toolsTrigger) {
        ev.preventDefault();
        ev.stopPropagation();
        toggleGameToolsPopover(toolsTrigger);
        return;
      }

      // 3) زر «🩺 تشخيص» داخل قائمة الأدوات
      const diagTrigger = target.closest("#btn-game-diagnostics");
      if (diagTrigger) {
        ev.preventDefault();
        closeGameToolsPopover();
        const tvSt = engine.getPairedState();
        const remEl = document.getElementById("board-remaining-pill");
        const remTxt = remEl ? remEl.textContent.trim() : "";
        const netTxt = typeof navigator !== "undefined" && navigator.onLine === false ? "أوفلاين" : "متصل بالإنترنت";
        const msg = `🩺 التشخيص: ${netTxt} • التلفزيون: ${tvSt.paired ? `متصل (${tvSt.code})` : "غير مربوط"}${remTxt ? ` • ${remTxt}` : ""}`;
        engine._toast(msg, "info");
        return;
      }

      // 4) إغلاق قائمة «أدوات» عند النقر على أي زر داخلها أو النقر خارجها
      const popover = document.getElementById("game-tools-popover");
      if (popover && !popover.hidden && popover.style.display !== "none") {
        if (popover.contains(target)) {
          if (target.closest("button")) {
            setTimeout(() => closeGameToolsPopover(), 0);
          }
        } else {
          closeGameToolsPopover();
        }
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        closeGameToolsPopover();
        engine.closePairModal();
      }
    });

    window.addEventListener("resize", () => {
      closeGameToolsPopover();
    });
  }

  engine.SFX_TYPES = SFX_TYPES;
  window.openTvPairingModal = openTvPairingModal;
  window.toggleGameToolsPopover = toggleGameToolsPopover;
  window.closeGameToolsPopover = closeGameToolsPopover;
  window.TaaleelahTvSync = engine;
})();
