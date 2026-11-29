/**
 * محرك المزامنة اللاسلكية لطور «تحدي الجمهور» (Family Feud) عبر Firebase Realtime Database
 * المسار المعزول: /feudRooms/{roomCode}
 * - متوافق حرفياً مع قواعد أمان Firebase:
 *   1) استدعاء ensureAuth / signInAnonymously قبل أي قراءة أو كتابة والتأكد من وجود auth.currentUser.uid
 *   2) إنشاء الغرفة على خطوتين: أولاً set على feudRooms/{roomCode}/meta، ثم set على publicState و hostPrivate
 *   3) بيانات اللاعب في feudRooms/{roomCode}/players/{uid} تحتوي على { uid, name, team } (طول name من 1 إلى 28)
 *   4) ضغطة الجرس في feudRooms/{roomCode}/buzzerWinner عبر runTransaction مع uid: auth.currentUser.uid
 * - تنظيف كامل لجميع مستمعي Firebase عند الخروج من الغرفة
 * - حماية جلسة تسجيل الدخول بحساب Google (لا يستدعي signInAnonymously إلا إذا كان currentUser === null)
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // 4 أحرف إنجليزية واضحة بدون O و I
  const OWNED_ROOMS_KEY = "feud-owned-rooms-v1";
  const STALE_ROOM_TTL_MS = 24 * 60 * 60 * 1000;

  function generateRoomCode() {
    const bytes = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let out = "";
    for (let i = 0; i < 4; i++) {
      out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
    }
    return out;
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
      this._role = null; // "master" | "player" | null
      this.roomCode = "";
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
      this._lastPlayerProfile = null; // { name, team, teamIdx }
      this._kicked = false;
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

    /**
     * نفس آلية المصادقة المستخدمة في quickRooms و quizRaceRooms:
     * - تشارك تطبيق المضيف لحماية جلسة تسجيل الدخول بحساب Google
     * - تستدعي signInAnonymously فقط عند auth.currentUser === null
     * - تتحقق صراحةً من وجود auth.currentUser.uid قبل السماح بأي قراءة أو كتابة
     */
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
      // نقطة حرجة: لا نستدعي signInAnonymously إلا عند auth.currentUser === null حمايةً لجلسة Google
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
     * إنشاء غرفة جديدة للمقدّم (رمز من 4 أحرف إنجليزية)
     * - أولاً: كتابة feudRooms/{roomCode}/meta وانتظار اكتمالها
     * - ثانياً: كتابة feudRooms/{roomCode}/publicState و hostPrivate (إن وُجدت)
     */
    async createRoom({
      initialPublicState = {},
      initialHostPrivate = null,
      onPlayers = null,
      onBuzzerWinner = null,
      onBuzzLock = null,
      onConnectionState = null
    } = {}) {
      if (this.isActive()) {
        await this.closeRoom();
      } else {
        this.disconnect();
      }

      const { sdk, db, uid } = await this.ensureAuth("host");
      const { ref, set, get, onValue } = sdk.dbMod;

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

      const basePath = `feudRooms/${roomCode}`;

      // الخطوة 1: كتابة meta فقط أولاً وانتظار اكتمالها لتفعيل ملكية الغرفة في قواعد الأمان
      await set(ref(db, `${basePath}/meta`), {
        ownerUid: uid,
        createdAt: Date.now(),
        joinLocked: false
      });

      // الخطوة 2: بعد نجاح كتابة meta، كتابة publicState و hostPrivate (إن وُجدت)
      const cleanState = stripUndefined(initialPublicState);
      await set(ref(db, `${basePath}/publicState`), cleanState);

      this._lastHostPrivateSig = "";
      if (initialHostPrivate && typeof initialHostPrivate === "object") {
        const cleanPrivate = stripUndefined(initialHostPrivate);
        try {
          await set(ref(db, `${basePath}/hostPrivate`), cleanPrivate);
          this._lastHostPrivateSig = JSON.stringify(cleanPrivate);
        } catch (_err) {}
      }

      this._role = "master";
      this.roomCode = roomCode;
      this.connected = true;
      this._lastPublicSig = JSON.stringify(cleanState);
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

      this._cleanupStaleOwnedRooms(sdk, db, roomCode).catch(() => {});

      return {
        roomCode,
        playerUrl: buildFeudPlayerUrl(roomCode),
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
        await sdk.dbMod.set(sdk.dbMod.ref(db, `feudRooms/${this.roomCode}/hostPrivate`), clean);
      } catch (_err) {}
    }

    /**
     * تصفير الفائز بالجرس في feudRooms/{roomCode}/buzzerWinner لفتح جولة مواجهة جديدة
     */
    async clearBuzzerWinner() {
      if (this._role !== "master" || !this.roomCode) return;
      try {
        const { sdk, db } = await this.ensureAuth("host");
        await sdk.dbMod.remove(sdk.dbMod.ref(db, `feudRooms/${this.roomCode}/buzzerWinner`));
      } catch (_err) {}
    }

    /**
     * واجهة متوافقة مع الاستدعاءات السابقة (تصفّر buzzerWinner عند فتح/إغلاق المواجهة)
     */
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
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
    }

    /**
     * انضمام لاعب لغرفة قائمة عبر رمز الغرفة (4 أحرف)
     */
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

    /**
     * تسجيل بيانات اللاعب في feudRooms/{roomCode}/players/{uid}
     * تحتوي إلزامياً على { uid, name, team } حيث uid === auth.currentUser.uid وطول name بين 1 و 28 حرفاً
     */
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
     * ضغط الجرس في مرحلة المواجهة داخل feudRooms/{roomCode}/buzzerWinner
     * باستخدام runTransaction مع uid: auth.currentUser.uid لمنع تضارب الضغطات المتزامنة
     */
    async triggerBuzz({ name, team = null, teamIdx = 0, roundKey = "" }) {
      if (!this.roomCode) {
        return { ok: false, won: false, reason: "not-connected" };
      }

      const cleanName = String(name || "لاعب").trim().slice(0, 28) || "لاعب";
      const cleanTeamIdx = normalizeTeamIdx(team !== null && team !== undefined ? team : teamIdx, 0);

      try {
        const { sdk, db, uid } = await this.ensureAuth("player");
        const { ref, runTransaction } = sdk.dbMod;
        const buzzRef = ref(db, `feudRooms/${this.roomCode}/buzzerWinner`);

        const txResult = await runTransaction(buzzRef, (current) => {
          // إذا سبقنا لاعب آخر وسجّل نفسه في buzzerWinner نلغي المعاملة فوراً
          if (current && current.uid) {
            return;
          }
          return {
            uid,
            name: cleanName,
            team: cleanTeamIdx,
            teamIdx: cleanTeamIdx,
            roundKey: String(roundKey || ""),
            ts: Date.now()
          };
        });

        const val = txResult && txResult.snapshot ? txResult.snapshot.val() : null;
        const won = Boolean(txResult && txResult.committed && val && val.uid === uid);
        return { ok: true, won, winner: val };
      } catch (err) {
        return { ok: false, won: false, reason: (err && err.message) || "tx-error" };
      }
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
      this.connected = false;
      this._lastPublicSig = "";
      this._lastHostPrivateSig = "";
      this._lastPlayerProfile = null;
      this._kicked = false;
    }
  }

  window.SeenJeemFamilyFeudSync = new FamilyFeudSyncEngine();
  window.SeenJeemFamilyFeudSyncUtils = {
    generateRoomCode,
    buildFeudPlayerUrl
  };
})();
