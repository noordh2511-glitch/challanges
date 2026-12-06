/**
 * محرك المزامنة اللاسلكية لطور «تحدي الجمهور» (Family Feud) عبر Firebase Realtime Database
 * - /feudRooms/{roomCode}:
 *   1) meta: { ownerUid, createdAt, joinLocked, hostMode }
 *   2) hostSecret: { token, pin } (محمي للمالك فقط) + hostPinLookup/{pin}: { token }
 *   3) publicState: حالة اللوحة غير المسربة (تُعرض على التلفزيون وهواتف اللاعبين)
 *   4) hostPrivate/{token}: الإجابات الكاملة وبيانات الجولة السريعة المكشوفة للمقدم فقط
 *   5) hostCommands/{token}/{cmdId}: أوامر التحكم اللحظية من هاتف المقدم إلى الشاشة الرئيسية
 *   6) buzzerWinner: ضغطة الجرس الذرية بدقة الميلي ثانية عبر runTransaction
 *   7) players/{uid}: قائمة اللاعبين المنضمين وفرقهم
 * - /feudSurveys/{surveyId}: استطلاعات تصويت الجمهور الحقيقي + إجابات الزوار (/responses/{uid})
 * - /feudBank/questions/{qId}: الأسئلة الرسمية المحوّلة من استطلاعات الجمهور
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const OWNED_ROOMS_KEY = "feud-owned-rooms-v1";
  const STALE_ROOM_TTL_MS = 24 * 60 * 60 * 1000;

  function randomFromAlphabet(alphabet, len) {
    const bytes = new Uint8Array(len);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let out = "";
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  }

  function generateRoomCode() {
    return randomFromAlphabet(ROOM_ALPHABET, 4);
  }

  function generateHostToken() {
    return randomFromAlphabet(TOKEN_ALPHABET, 22);
  }

  function generateHostPin() {
    return randomFromAlphabet("0123456789", 4);
  }

  function sanitizeKey(raw) {
    return (
      String(raw || "")
        .trim()
        .replace(/[.#$\[\]\/\s]+/g, "_")
        .slice(0, 48) || "default"
    );
  }

  function normalizeTeamIdx(rawTeam, fallbackIdx = 0) {
    if (rawTeam === 1 || rawTeam === "1" || rawTeam === "team2" || rawTeam === "B") return 1;
    if (rawTeam === 0 || rawTeam === "0" || rawTeam === "team1" || rawTeam === "A") return 0;
    return Number(fallbackIdx) === 1 ? 1 : 0;
  }

  function buildFeudPlayerUrl(roomCode) {
    try {
      const u = new URL(window.location.href);
      u.search = "";
      u.hash = "";
      u.searchParams.set("mode", "feud-player");
      if (roomCode) u.searchParams.set("room", roomCode);
      return u.toString();
    } catch (_err) {
      return `?mode=feud-player&room=${roomCode || ""}`;
    }
  }

  function buildFeudHostUrl(roomCode, hostToken, hostPin = "") {
    try {
      const u = new URL(window.location.href);
      u.search = "";
      u.hash = "";
      u.searchParams.set("mode", "feud-host");
      if (roomCode) u.searchParams.set("room", roomCode);
      if (hostToken) u.searchParams.set("token", hostToken);
      if (hostPin) u.searchParams.set("pin", hostPin);
      return u.toString();
    } catch (_err) {
      return `?mode=feud-host&room=${roomCode || ""}&token=${hostToken || ""}${hostPin ? `&pin=${hostPin}` : ""}`;
    }
  }

  function stripUndefined(obj) {
    if (obj === undefined) return null;
    if (obj === null || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(stripUndefined);
    const out = {};
    Object.keys(obj).forEach((k) => {
      if (obj[k] !== undefined) out[k] = stripUndefined(obj[k]);
    });
    return out;
  }

  function loadOwnedRooms() {
    try {
      const raw = localStorage.getItem(OWNED_ROOMS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((r) => r && typeof r.roomCode === "string" && r.roomCode.length === 4)
        : [];
    } catch (_err) {
      return [];
    }
  }

  function saveOwnedRooms(list) {
    try {
      localStorage.setItem(OWNED_ROOMS_KEY, JSON.stringify(Array.isArray(list) ? list : []));
    } catch (_err) {}
  }

  function recordOwnedRoom(roomCode, ownerUid) {
    if (!roomCode) return;
    const now = Date.now();
    const list = loadOwnedRooms().filter((r) => r.roomCode !== roomCode);
    list.push({ roomCode, createdAt: now, lastActivityAt: now, ownerUid: ownerUid || "" });
    saveOwnedRooms(list.slice(-20));
  }

  function removeOwnedRoomLocal(roomCode) {
    if (!roomCode) return;
    saveOwnedRooms(loadOwnedRooms().filter((r) => r.roomCode !== roomCode));
  }

  class FamilyFeudSyncEngine {
    constructor() {
      this._sdk = null;
      this._app = null;
      this._auth = null;
      this._db = null;
      this._uid = null;
      this._activeConfigSignature = "";
      this._unsubs = [];
      this._role = null; // "master" | "player" | "remote-host" | null
      this.roomCode = "";
      this.hostToken = "";
      this.hostPin = "";
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
      this._lastPlayerProfile = null;
      this._kicked = false;
      this._handledCommandIds = new Set();
    }

    isConfigured() {
      return Boolean(window.SeenJeemFirebaseConfig && window.SeenJeemFirebaseConfig.isConfigured());
    }

    isActive() {
      return Boolean(this._role && this.roomCode);
    }

    getUid() {
      return (this._auth && this._auth.currentUser && this._auth.currentUser.uid) || this._uid || "";
    }

    getPlayerUrl(roomCode = this.roomCode) {
      return roomCode ? buildFeudPlayerUrl(roomCode) : "";
    }

    getHostUrl(roomCode = this.roomCode, token = this.hostToken, pin = this.hostPin) {
      return roomCode && (token || pin) ? buildFeudHostUrl(roomCode, token, pin) : "";
    }

    async _loadSdk() {
      if (this._sdk) return this._sdk;
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, authMod, dbMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-database.js`)
      ]);
      this._sdk = { appMod, authMod, dbMod };
      return this._sdk;
    }

    async ensureAuth(roleTag = "host") {
      const cfg = window.SeenJeemFirebaseConfig ? window.SeenJeemFirebaseConfig.getConfig() : null;
      if (!window.SeenJeemFirebaseConfig || !window.SeenJeemFirebaseConfig.isValidConfig(cfg)) {
        throw new Error("خدمة الغرف الجماعية غير متوفرة حالياً — يمكنك اللعب بوضع الجهاز الواحد.");
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("لا يوجد اتصال بالإنترنت حالياً لفتح غرفة «تحدي الجمهور».");
      }

      const sdk = await this._loadSdk();
      this._sdk = sdk;
      const sig = `${roleTag}:${JSON.stringify(cfg)}`;

      if (!this._app || this._activeConfigSignature !== sig) {
        const isHostRole = roleTag === "host";
        const appName = isHostRole
          ? `seen-jeem-host-${sanitizeKey(cfg.projectId)}`
          : `seen-jeem-feud-${sanitizeKey(roleTag)}-${sanitizeKey(cfg.projectId)}`;
        const existingApp = sdk.appMod.getApps().find((a) => a.name === appName);
        if (this._app && !isHostRole && this._app.name !== appName) {
          try {
            await sdk.appMod.deleteApp(this._app);
          } catch (_err) {}
        }
        this._app = existingApp || sdk.appMod.initializeApp(cfg, appName);
        this._auth = sdk.authMod.getAuth(this._app);
        this._db = sdk.dbMod.getDatabase(this._app);
        this._activeConfigSignature = sig;
      }

      if (typeof this._auth.authStateReady === "function") {
        await this._auth.authStateReady();
      }
      let cred = null;
      if (this._auth.currentUser === null) {
        cred = await sdk.authMod.signInAnonymously(this._auth);
      }

      const uid =
        (this._auth.currentUser && this._auth.currentUser.uid) ||
        (cred && cred.user && cred.user.uid) ||
        null;
      if (!uid) {
        throw new Error("تعذّر إنشاء الجلسة حالياً، يرجى المحاولة مرة أخرى.");
      }

      this._uid = uid;
      return { sdk, db: this._db, auth: this._auth, uid };
    }

    async _ensureInitialized(roleTag = "host") {
      return this.ensureAuth(roleTag);
    }

    _clearListeners() {
      this._unsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_err) {}
      });
      this._unsubs = [];
    }

    _watchConnected(sdk, db, onConnectionState) {
      const connRef = sdk.dbMod.ref(db, ".info/connected");
      const unsub = sdk.dbMod.onValue(connRef, (snap) => {
        const isConn = Boolean(snap.val());
        this.connected = isConn;
        if (isConn && this._role === "master" && this.roomCode) {
          const metaRef = sdk.dbMod.ref(db, `feudRooms/${this.roomCode}/meta`);
          sdk.dbMod
            .onDisconnect(metaRef)
            .update({ hostOnline: false, disconnectedAt: Date.now() })
            .catch(() => {});
          sdk.dbMod
            .update(metaRef, { hostOnline: true, disconnectedAt: null })
            .catch(() => {});
        }
        if (isConn && this._role === "player" && this.roomCode && this._lastPlayerProfile && !this._kicked) {
          this.registerPlayer(this._lastPlayerProfile).catch(() => {});
        }
        if (typeof onConnectionState === "function") onConnectionState(isConn);
      });
      this._unsubs.push(unsub);
    }

    async _cleanupStaleOwnedRooms(sdk, db, excludeCode) {
      const now = Date.now();
      const stale = loadOwnedRooms().filter(
        (r) => r.roomCode !== excludeCode && now - (Number(r.lastActivityAt) || Number(r.createdAt) || 0) > STALE_ROOM_TTL_MS
      );
      for (const entry of stale) {
        try {
          await sdk.dbMod.remove(sdk.dbMod.ref(db, `feudRooms/${entry.roomCode}`));
          removeOwnedRoomLocal(entry.roomCode);
        } catch (_err) {
          removeOwnedRoomLocal(entry.roomCode);
        }
      }
    }

    /**
     * إنشاء غرفة جديدة (الشاشة الرئيسية / المضيف) مع توليد Host Token + Host PIN
     */
    async createRoom({
      hostMode = false,
      initialPublicState = {},
      initialHostPrivate = null,
      onPlayers = null,
      onBuzzerWinner = null,
      onBuzzLock = null,
      onHostCommand = null,
      onConnectionState = null
    } = {}) {
      if (this.isActive()) {
        await this.closeRoom();
      } else {
        this.disconnect();
      }

      const { sdk, db, uid } = await this.ensureAuth("host");
      const { ref, set, get, onValue, remove } = sdk.dbMod;

      let roomCode = generateRoomCode();
      for (let i = 0; i < 6; i++) {
        try {
          const existing = await get(ref(db, `feudRooms/${roomCode}/meta`));
          if (!existing.exists()) break;
          roomCode = generateRoomCode();
        } catch (_err) {
          break;
        }
      }

      const hostToken = generateHostToken();
      const hostPin = generateHostPin();
      const basePath = `feudRooms/${roomCode}`;

      // الخطوة 1: إنشاء meta لتفعيل ملكية الغرفة
      await set(ref(db, `${basePath}/meta`), {
        ownerUid: uid,
        createdAt: Date.now(),
        joinLocked: false,
        hostMode: Boolean(hostMode)
      });

      // الخطوة 2: تخزين السر (token + pin) للتحكم الآمن من هاتف المقدم
      try {
        await set(ref(db, `${basePath}/hostSecret`), { token: hostToken, pin: hostPin });
        await set(ref(db, `${basePath}/hostPinLookup/${hostPin}`), { token: hostToken });
      } catch (_secErr) {}

      // الخطوة 3: كتابة publicState و hostPrivate/{token}
      const cleanState = stripUndefined(initialPublicState);
      await set(ref(db, `${basePath}/publicState`), cleanState);

      this._lastHostPrivateSig = "";
      if (initialHostPrivate && typeof initialHostPrivate === "object") {
        const cleanPrivate = stripUndefined(initialHostPrivate);
        try {
          await set(ref(db, `${basePath}/hostPrivate/${hostToken}`), cleanPrivate);
          this._lastHostPrivateSig = JSON.stringify(cleanPrivate);
        } catch (_err) {
          // fallback لقواعد أقدم إن لم تُنشر بعد
          try {
            await set(ref(db, `${basePath}/hostPrivate`), cleanPrivate);
          } catch (_err2) {}
        }
      }

      this._role = "master";
      this.roomCode = roomCode;
      this.hostToken = hostToken;
      this.hostPin = hostPin;
      this.connected = true;
      this._lastPublicSig = JSON.stringify(cleanState);
      this._handledCommandIds = new Set();
      recordOwnedRoom(roomCode, uid);

      this._watchConnected(sdk, db, onConnectionState);

      this._unsubs.push(
        onValue(
          ref(db, `${basePath}/players`),
          (snap) => {
            if (typeof onPlayers === "function") onPlayers(snap.val() || {});
          },
          () => {}
        )
      );

      const buzzerCallback = typeof onBuzzerWinner === "function" ? onBuzzerWinner : onBuzzLock;
      this._unsubs.push(
        onValue(
          ref(db, `${basePath}/buzzerWinner`),
          (snap) => {
            if (typeof buzzerCallback === "function") buzzerCallback(snap.val() || null);
          },
          () => {}
        )
      );

      // الاستماع لأوامر هاتف المقدم عبر hostCommands/{hostToken}
      this._unsubs.push(
        onValue(
          ref(db, `${basePath}/hostCommands/${hostToken}`),
          (snap) => {
            const cmds = snap.val();
            if (!cmds || typeof cmds !== "object") return;
            const entries = Object.entries(cmds).sort(
              (a, b) => (Number(a[1] && a[1].sentAt) || 0) - (Number(b[1] && b[1].sentAt) || 0)
            );
            entries.forEach(([cmdId, cmd]) => {
              if (!cmd || typeof cmd !== "object" || this._handledCommandIds.has(cmdId)) return;
              this._handledCommandIds.add(cmdId);
              if (this._handledCommandIds.size > 200) {
                const first = this._handledCommandIds.values().next().value;
                this._handledCommandIds.delete(first);
              }
              remove(ref(db, `${basePath}/hostCommands/${hostToken}/${cmdId}`)).catch(() => {});
              if (typeof onHostCommand === "function") {
                onHostCommand(cmd, cmdId);
              }
            });
          },
          () => {}
        )
      );

      this._cleanupStaleOwnedRooms(sdk, db, roomCode).catch(() => {});

      return {
        roomCode,
        hostToken,
        hostPin,
        playerUrl: buildFeudPlayerUrl(roomCode),
        hostUrl: buildFeudHostUrl(roomCode, hostToken, hostPin),
        uid
      };
    }

    async publishPublicState(rawState) {
      if (this._role !== "master" || !this.roomCode) return;
      const clean = stripUndefined(rawState || {});
      const sig = JSON.stringify(clean);
      if (sig === this._lastPublicSig) return;
      this._lastPublicSig = sig;
      try {
        const { sdk, db } = await this.ensureAuth("host");
        await sdk.dbMod.set(sdk.dbMod.ref(db, `feudRooms/${this.roomCode}/publicState`), clean);
      } catch (_err) {}
    }

    async publishHostPrivate(rawPrivate) {
      if (this._role !== "master" || !this.roomCode) return;
      const clean = stripUndefined(rawPrivate || {});
      const sig = JSON.stringify(clean);
      if (sig === this._lastHostPrivateSig) return;
      this._lastHostPrivateSig = sig;
      try {
        const { sdk, db } = await this.ensureAuth("host");
        const path = this.hostToken
          ? `feudRooms/${this.roomCode}/hostPrivate/${this.hostToken}`
          : `feudRooms/${this.roomCode}/hostPrivate`;
        await sdk.dbMod.set(sdk.dbMod.ref(db, path), clean);
      } catch (_err) {}
    }

    async clearBuzzerWinner() {
      if (this._role !== "master" || !this.roomCode) return;
      try {
        const { sdk, db } = await this.ensureAuth("host");
        await sdk.dbMod.remove(sdk.dbMod.ref(db, `feudRooms/${this.roomCode}/buzzerWinner`));
      } catch (_err) {}
    }

    async setBuzzLockState({ locked = false } = {}) {
      if (this._role !== "master" || !this.roomCode) return;
      if (!locked) {
        await this.clearBuzzerWinner();
      }
    }

    async kickPlayer(targetUid) {
      if (this._role !== "master" || !this.roomCode || !targetUid) {
        return { ok: false };
      }
      try {
        const { sdk, db } = await this.ensureAuth("host");
        const { ref, set, remove } = sdk.dbMod;
        try {
          await set(ref(db, `feudRooms/${this.roomCode}/kicked/${targetUid}`), true);
        } catch (_kickErr) {}
        await remove(ref(db, `feudRooms/${this.roomCode}/players/${targetUid}`));
        return { ok: true };
      } catch (_err) {
        return { ok: false };
      }
    }

    async closeRoom() {
      const code = this.roomCode;
      const canDelete = this._role === "master" && code && this._sdk && this._db;
      this._clearListeners();
      if (canDelete) {
        try {
          await this._sdk.dbMod.onDisconnect(this._sdk.dbMod.ref(this._db, `feudRooms/${code}/meta`)).cancel();
        } catch (_err) {}
        try {
          await this._sdk.dbMod.remove(this._sdk.dbMod.ref(this._db, `feudRooms/${code}`));
        } catch (_err) {}
        removeOwnedRoomLocal(code);
      }
      this._role = null;
      this.roomCode = "";
      this.hostToken = "";
      this.hostPin = "";
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
      this._handledCommandIds.clear();
    }

    /* =========================================================
       اتصال هاتف المقدم (Host Controller عبر QR Token أو Host PIN)
       ========================================================= */
    async joinAsRemoteHost(
      rawCode,
      { token = "", pin = "", onPublicState, onHostPrivate, onPlayers, onBuzzerWinner, onConnectionState } = {}
    ) {
      const cleanCode = String(rawCode || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
      if (cleanCode.length !== 4) {
        throw new Error("يرجى إدخال رمز الغرفة المكوّن من 4 أحرف إنجليزية.");
      }

      this.disconnect();
      const { sdk, db, uid } = await this.ensureAuth("remote-host");
      const { ref, get, onValue } = sdk.dbMod;

      const metaSnap = await get(ref(db, `feudRooms/${cleanCode}/meta`));
      if (!metaSnap.exists()) {
        throw new Error(`الغرفة «${cleanCode}» غير موجودة أو تم إغلاقها.`);
      }

      let resolvedToken = String(token || "").trim();
      const cleanPin = String(pin || "").trim().replace(/[^0-9]/g, "");
      if (!resolvedToken && cleanPin.length === 4) {
        const pinSnap = await get(ref(db, `feudRooms/${cleanCode}/hostPinLookup/${cleanPin}`));
        if (pinSnap.exists() && pinSnap.val() && pinSnap.val().token) {
          resolvedToken = String(pinSnap.val().token).trim();
        }
      }
      if (!resolvedToken) {
        throw new Error("رمز حماية المقدم (PIN أو رابط QR) غير صحيح.");
      }

      // التحقق الفعلي من صلاحية القراءة على hostPrivate/{token}
      let initialPrivate = null;
      try {
        const privSnap = await get(ref(db, `feudRooms/${cleanCode}/hostPrivate/${resolvedToken}`));
        initialPrivate = privSnap.exists() ? privSnap.val() : {};
      } catch (_permErr) {
        throw new Error("تعذّر التحقق من صلاحية المقدم — تأكد من رمز PIN أو أعد مسح QR الخاص بالمقدم.");
      }

      this._role = "remote-host";
      this.roomCode = cleanCode;
      this.hostToken = resolvedToken;

      this._watchConnected(sdk, db, onConnectionState);

      if (typeof onHostPrivate === "function" && initialPrivate) {
        onHostPrivate(initialPrivate);
      }

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/publicState`),
          (snap) => {
            if (typeof onPublicState === "function") onPublicState(snap.val() || null);
          },
          () => {}
        )
      );

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/hostPrivate/${resolvedToken}`),
          (snap) => {
            if (typeof onHostPrivate === "function") onHostPrivate(snap.val() || null);
          },
          () => {}
        )
      );

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/players`),
          (snap) => {
            if (typeof onPlayers === "function") onPlayers(snap.val() || {});
          },
          () => {}
        )
      );

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/buzzerWinner`),
          (snap) => {
            if (typeof onBuzzerWinner === "function") onBuzzerWinner(snap.val() || null);
          },
          () => {}
        )
      );

      return { roomCode: cleanCode, token: resolvedToken, uid };
    }

    async sendHostCommand(type, payload = {}) {
      if (this._role !== "remote-host" || !this.roomCode || !this.hostToken) {
        return { ok: false, error: "غير متصل بغرفة كمقدم." };
      }
      try {
        const { sdk, db, uid } = await this.ensureAuth("remote-host");
        const { ref, set } = sdk.dbMod;
        const cmdId = `c_${Date.now().toString(36)}_${randomFromAlphabet(TOKEN_ALPHABET, 6)}`;
        const cmdObj = stripUndefined({
          type: String(type || ""),
          payload: payload && typeof payload === "object" ? payload : {},
          uid,
          sentAt: Date.now()
        });
        await set(ref(db, `feudRooms/${this.roomCode}/hostCommands/${this.hostToken}/${cmdId}`), cmdObj);
        return { ok: true, cmdId };
      } catch (err) {
        return { ok: false, error: (err && err.message) || "send-failed" };
      }
    }

    /* =========================================================
       انضمام لاعب للجرس (Player Buzzer)
       ========================================================= */
    async joinRoom(
      rawCode,
      { onPublicState, onPlayers, onBuzzerWinner, onBuzzLock, onKicked, onConnectionState } = {}
    ) {
      const cleanCode = String(rawCode || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
      if (cleanCode.length !== 4) {
        throw new Error("يرجى إدخال رمز الغرفة المكوّن من 4 أحرف إنجليزية.");
      }

      this.disconnect();
      const { sdk, db, uid } = await this.ensureAuth("player");
      const { ref, get, onValue } = sdk.dbMod;

      const metaSnap = await get(ref(db, `feudRooms/${cleanCode}/meta`));
      if (!metaSnap.exists()) {
        throw new Error(`الغرفة «${cleanCode}» غير موجودة أو تم إغلاقها.`);
      }
      const metaVal = metaSnap.val() || {};
      if (metaVal.joinLocked === true) {
        throw new Error("🔒 الانضمام لهذه الغرفة مقفل حالياً من قِبل المقدم.");
      }

      this._role = "player";
      this.roomCode = cleanCode;
      this._kicked = false;

      this._watchConnected(sdk, db, onConnectionState);

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/publicState`),
          (snap) => {
            if (typeof onPublicState === "function") onPublicState(snap.val() || null);
          },
          () => {}
        )
      );

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/players`),
          (snap) => {
            if (typeof onPlayers === "function") onPlayers(snap.val() || {});
          },
          () => {}
        )
      );

      const buzzerCallback = typeof onBuzzerWinner === "function" ? onBuzzerWinner : onBuzzLock;
      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/buzzerWinner`),
          (snap) => {
            if (typeof buzzerCallback === "function") buzzerCallback(snap.val() || null);
          },
          () => {}
        )
      );

      this._unsubs.push(
        onValue(
          ref(db, `feudRooms/${cleanCode}/kicked/${uid}`),
          (snap) => {
            if (snap.val() === true) {
              this._kicked = true;
              if (typeof onKicked === "function") onKicked();
            }
          },
          () => {}
        )
      );

      return { roomCode: cleanCode, uid };
    }

    async registerPlayer({ name, team = null, teamIdx = 0 }) {
      if (this._role !== "player" || !this.roomCode) {
        return { ok: false, error: "لم يتم الاتصال بالغرفة بعد." };
      }

      const cleanName = String(name || "").trim().slice(0, 28);
      if (cleanName.length < 1 || cleanName.length > 28) {
        return { ok: false, error: "يرجى كتابة اسمك أولاً (من 1 إلى 28 حرفاً)." };
      }
      const cleanTeamIdx = normalizeTeamIdx(team !== null && team !== undefined ? team : teamIdx, 0);

      try {
        const { sdk, db, uid } = await this.ensureAuth("player");
        const { ref, set, onDisconnect } = sdk.dbMod;
        const pRef = ref(db, `feudRooms/${this.roomCode}/players/${uid}`);
        await set(pRef, {
          uid,
          name: cleanName,
          team: cleanTeamIdx,
          teamIdx: cleanTeamIdx,
          online: true,
          joinedAt: Date.now()
        });
        try {
          await onDisconnect(pRef).remove();
        } catch (_odErr) {}
        this._lastPlayerProfile = { name: cleanName, team: cleanTeamIdx, teamIdx: cleanTeamIdx };
        return { ok: true, uid };
      } catch (err) {
        const msg = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر الانضمام للغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر الانضمام للغرفة حالياً، يرجى المحاولة مرة أخرى.";
        return { ok: false, error: msg };
      }
    }

    /**
     * ضغط الجرس بدقة الميلي ثانية داخل feudRooms/{roomCode}/buzzerWinner عبر runTransaction
     */
    async triggerBuzz({ name, team = null, teamIdx = 0, roundKey = "", openedAt = 0 }) {
      if (!this.roomCode) {
        return { ok: false, won: false, reason: "not-connected" };
      }

      const cleanName = String(name || "لاعب").trim().slice(0, 28) || "لاعب";
      const cleanTeamIdx = normalizeTeamIdx(team !== null && team !== undefined ? team : teamIdx, 0);
      const clientTs = Date.now();
      const reactionMs = openedAt && clientTs >= openedAt ? clientTs - openedAt : null;

      try {
        const { sdk, db, uid } = await this.ensureAuth("player");
        const { ref, runTransaction } = sdk.dbMod;
        const buzzRef = ref(db, `feudRooms/${this.roomCode}/buzzerWinner`);

        const txResult = await runTransaction(buzzRef, (current) => {
          if (current && current.uid) {
            return;
          }
          return {
            uid,
            name: cleanName,
            team: cleanTeamIdx,
            teamIdx: cleanTeamIdx,
            roundKey: String(roundKey || ""),
            ts: clientTs,
            reactionMs
          };
        });

        const val = txResult && txResult.snapshot ? txResult.snapshot.val() : null;
        const won = Boolean(txResult && txResult.committed && val && val.uid === uid);
        return { ok: true, won, winner: val };
      } catch (err) {
        return { ok: false, won: false, reason: (err && err.message) || "tx-error" };
      }
    }

    /* =========================================================
       استطلاعات تصويت الجمهور (/feudSurveys و /feudBank/questions)
       ========================================================= */
    async listSurveys() {
      const { sdk, db, uid } = await this.ensureAuth("host");
      const { ref, get } = sdk.dbMod;
      const snap = await get(ref(db, "feudSurveys"));
      const raw = snap.exists() ? snap.val() : {};
      const list = Object.entries(raw || {})
        .filter(([, v]) => v && typeof v === "object" && v.question)
        .map(([id, v]) => {
          const responsesObj = v.responses && typeof v.responses === "object" ? v.responses : {};
          const responses = Object.values(responsesObj).filter((r) => r && typeof r.answer === "string" && r.answer.trim());
          const myResponse = uid && responsesObj[uid] ? responsesObj[uid] : null;
          return {
            id,
            question: String(v.question || "").trim(),
            pack: String(v.pack || "daily_life").trim(),
            status: v.status || "active",
            createdAt: Number(v.createdAt) || 0,
            publishedQuestionId: v.publishedQuestionId || "",
            responses,
            responseCount: responses.length,
            myAnswer: myResponse ? String(myResponse.answer || "") : ""
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      return { list, uid };
    }

    async submitSurveyResponse(surveyId, answerText, playerName = "") {
      const cleanSurveyId = sanitizeKey(surveyId);
      const cleanAnswer = String(answerText || "").trim().slice(0, 60);
      if (!cleanAnswer) {
        throw new Error("يرجى كتابة إجابة قصيرة أولاً.");
      }
      const { sdk, db, uid } = await this.ensureAuth("host");
      const { ref, set } = sdk.dbMod;
      await set(ref(db, `feudSurveys/${cleanSurveyId}/responses/${uid}`), {
        uid,
        answer: cleanAnswer,
        playerName: String(playerName || "").trim().slice(0, 28) || "زائر",
        createdAt: Date.now()
      });
      return { ok: true, uid };
    }

    async createSurvey({ question, pack = "daily_life" }) {
      const cleanQ = String(question || "").trim().slice(0, 180);
      if (cleanQ.length < 6) {
        throw new Error("يرجى كتابة سؤال استطلاع واضح (6 أحرف على الأقل).");
      }
      const { sdk, db } = await this.ensureAuth("host");
      const { ref, set } = sdk.dbMod;
      const surveyId = `srv_${Date.now().toString(36)}_${randomFromAlphabet(TOKEN_ALPHABET, 4)}`;
      await set(ref(db, `feudSurveys/${surveyId}`), {
        id: surveyId,
        question: cleanQ,
        pack: String(pack || "daily_life").trim(),
        status: "active",
        createdAt: Date.now()
      });
      return { ok: true, surveyId };
    }

    async updateSurveyStatus(surveyId, status) {
      const cleanId = sanitizeKey(surveyId);
      const { sdk, db } = await this.ensureAuth("host");
      const { ref, update } = sdk.dbMod;
      await update(ref(db, `feudSurveys/${cleanId}`), { status: String(status || "active") });
      return { ok: true };
    }

    async deleteSurvey(surveyId) {
      const cleanId = sanitizeKey(surveyId);
      const { sdk, db } = await this.ensureAuth("host");
      const { ref, remove } = sdk.dbMod;
      await remove(ref(db, `feudSurveys/${cleanId}`));
      return { ok: true };
    }

    async publishSurveyToFeudBank({ surveyId, question, pack = "daily_life", answers = [] }) {
      const cleanQ = String(question || "").trim();
      const cleanAnswers = (Array.isArray(answers) ? answers : [])
        .map((a) => ({ text: String(a.text || "").trim(), points: Math.max(1, Math.round(Number(a.points) || 0)) }))
        .filter((a) => a.text && a.points > 0)
        .sort((a, b) => b.points - a.points)
        .slice(0, 6);

      if (!cleanQ || cleanAnswers.length < 4) {
        throw new Error("يجب توفر 4 إجابات صالحة على الأقل لتحويل الاستطلاع إلى سؤال رسمي.");
      }

      // توحيد مجموع النقاط إلى 100 بدقة
      const sum = cleanAnswers.reduce((s, a) => s + a.points, 0);
      if (sum !== 100 && sum > 0) {
        let running = 0;
        for (let i = 0; i < cleanAnswers.length; i++) {
          if (i === cleanAnswers.length - 1) {
            cleanAnswers[i].points = Math.max(1, 100 - running);
          } else {
            const scaled = Math.max(1, Math.round((cleanAnswers[i].points / sum) * 100));
            cleanAnswers[i].points = scaled;
            running += scaled;
          }
        }
        cleanAnswers.sort((a, b) => b.points - a.points);
      }

      const { sdk, db } = await this.ensureAuth("host");
      const { ref, set, update } = sdk.dbMod;
      const qId = `feud-comm-${sanitizeKey(surveyId || Date.now().toString(36))}`;
      const questionObj = {
        id: qId,
        pack: String(pack || "daily_life").trim(),
        question: cleanQ,
        answers: cleanAnswers,
        source: "community",
        surveyId: String(surveyId || ""),
        publishedAt: Date.now()
      };

      await set(ref(db, `feudBank/questions/${qId}`), questionObj);
      if (surveyId) {
        await update(ref(db, `feudSurveys/${sanitizeKey(surveyId)}`), {
          status: "published",
          publishedQuestionId: qId,
          publishedAt: Date.now()
        });
      }

      if (window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.addCustomBankQuestion === "function") {
        window.SeenJeemFamilyFeudBank.addCustomBankQuestion(questionObj);
      }

      return { ok: true, question: questionObj };
    }

    async fetchPublishedBankQuestions() {
      const { sdk, db } = await this.ensureAuth("host");
      const { ref, get } = sdk.dbMod;
      const snap = await get(ref(db, "feudBank/questions"));
      if (!snap.exists()) return [];
      const raw = snap.val() || {};
      return Object.values(raw).filter((q) => q && typeof q === "object" && q.id && q.question);
    }

    disconnect() {
      const wasPlayer = this._role === "player" && this.roomCode && this._uid && this._sdk && this._db;
      const code = this.roomCode;
      const uid = this._uid;
      this._clearListeners();
      if (wasPlayer) {
        try {
          this._sdk.dbMod.remove(this._sdk.dbMod.ref(this._db, `feudRooms/${code}/players/${uid}`)).catch(() => {});
        } catch (_err) {}
      }
      this._role = null;
      this.roomCode = "";
      this.hostToken = "";
      this.hostPin = "";
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
      this._lastPlayerProfile = null;
      this._kicked = false;
      this._handledCommandIds.clear();
    }
  }

  window.SeenJeemFamilyFeudSync = new FamilyFeudSyncEngine();
  window.SeenJeemFamilyFeudSyncUtils = {
    generateRoomCode,
    generateHostToken,
    generateHostPin,
    buildFeudPlayerUrl,
    buildFeudHostUrl
  };
})();
