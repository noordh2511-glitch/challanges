/**
 * محرك المزامنة اللاسلكية لطور «تحدي الجمهور» (Family Feud) عبر Firebase Realtime Database
 * المسار المعزول: /feudRooms/{roomCode}
 * - رمز غرفة من 4 أحرف إنجليزية واضحة (بدون O و I)
 * - نظام الجرس السريع في مرحلة المواجهة عبر runTransaction لمنع تضارب الضغطات المتزامنة
 * - تنظيف كامل لجميع مستمعي Firebase (off / unsubscribe) عند الخروج من الغرفة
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
      this._lastPlayerProfile = null; // { name, teamIdx }
      this._kicked = false;
    }

    isConfigured() {
      return Boolean(window.SeenJeemFirebaseConfig && window.SeenJeemFirebaseConfig.isConfigured());
    }

    isActive() {
      return Boolean(this._role && this.roomCode);
    }

    getUid() {
      return this._uid || "";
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

    async _ensureInitialized(roleTag = "host") {
      const cfg = window.SeenJeemFirebaseConfig ? window.SeenJeemFirebaseConfig.getConfig() : null;
      if (!window.SeenJeemFirebaseConfig || !window.SeenJeemFirebaseConfig.isValidConfig(cfg)) {
        throw new Error("خدمة Firebase غير مفعّلة حالياً — يمكنك اللعب بوضع الجهاز الواحد.");
      }
      if (!navigator.onLine) {
        throw new Error("لا يوجد اتصال بالإنترنت حالياً لفتح غرفة «تحدي الجمهور».");
      }

      const sdk = await this._loadSdk();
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
      if (this._auth.currentUser === null) {
        const cred = await sdk.authMod.signInAnonymously(this._auth);
        this._uid = cred && cred.user ? cred.user.uid : null;
      } else {
        this._uid = this._auth.currentUser.uid;
      }

      return { sdk, db: this._db, uid: this._uid };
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
            .update({ hostOnline: false, disconnectedAt: sdk.dbMod.serverTimestamp() })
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
     */
    async createRoom({
      initialPublicState = {},
      onPlayers = null,
      onBuzzLock = null,
      onConnectionState = null
    } = {}) {
      this.disconnect();
      const { sdk, db, uid } = await this._ensureInitialized("host");
      const { ref, set, get, onValue, serverTimestamp } = sdk.dbMod;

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

      const cleanState = stripUndefined(initialPublicState);
      await set(ref(db, `feudRooms/${roomCode}`), {
        meta: {
          ownerUid: uid,
          createdAt: serverTimestamp(),
          lastActivityAt: serverTimestamp(),
          hostOnline: true,
          joinLocked: false
        },
        publicState: cleanState,
        buzzLock: {
          locked: true,
          roundKey: "init",
          uid: null,
          name: "",
          teamIdx: null,
          ts: 0
        }
      });

      this._role = "master";
      this.roomCode = roomCode;
      this._lastPublicSig = JSON.stringify(cleanState);
      recordOwnedRoom(roomCode, uid);

      this._watchConnected(sdk, db, onConnectionState);

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${roomCode}/players`), (snap) => {
          if (typeof onPlayers === "function") onPlayers(snap.val() || {});
        })
      );

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${roomCode}/buzzLock`), (snap) => {
          if (typeof onBuzzLock === "function") onBuzzLock(snap.val() || null);
        })
      );

      this._cleanupStaleOwnedRooms(sdk, db, roomCode).catch(() => {});

      return {
        roomCode,
        playerUrl: buildFeudPlayerUrl(roomCode),
        uid
      };
    }

    async publishPublicState(rawState) {
      if (this._role !== "master" || !this.roomCode || !this._sdk || !this._db) return;
      const clean = stripUndefined(rawState || {});
      const sig = JSON.stringify(clean);
      if (sig === this._lastPublicSig) return;
      this._lastPublicSig = sig;
      const { ref, set } = this._sdk.dbMod;
      try {
        await set(ref(this._db, `feudRooms/${this.roomCode}/publicState`), clean);
      } catch (_err) {}
    }

    /**
     * فتح أو قفل الجرس في مرحلة المواجهة (Face-Off)
     */
    async setBuzzLockState({ locked = false, roundKey = "" } = {}) {
      if (this._role !== "master" || !this.roomCode || !this._sdk || !this._db) return;
      const { ref, set } = this._sdk.dbMod;
      try {
        await set(ref(this._db, `feudRooms/${this.roomCode}/buzzLock`), {
          locked: Boolean(locked),
          roundKey: String(roundKey || ""),
          uid: null,
          name: "",
          teamIdx: null,
          ts: 0
        });
      } catch (_err) {}
    }

    async kickPlayer(targetUid) {
      if (this._role !== "master" || !this.roomCode || !targetUid || !this._sdk || !this._db) {
        return { ok: false };
      }
      const { ref, set, remove } = this._sdk.dbMod;
      try {
        await set(ref(this._db, `feudRooms/${this.roomCode}/kicked/${targetUid}`), true);
        await remove(ref(this._db, `feudRooms/${this.roomCode}/players/${targetUid}`));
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
          await this._sdk.dbMod.remove(this._sdk.dbMod.ref(this._db, `feudRooms/${code}`));
        } catch (_err) {}
        removeOwnedRoomLocal(code);
      }
      this._role = null;
      this.roomCode = "";
      this.connected = false;
      this._lastPublicSig = "";
    }

    /**
     * انضمام لاعب لغرفة قائمة عبر رمز الغرفة (4 أحرف)
     */
    async joinRoom(rawCode, { onPublicState, onPlayers, onBuzzLock, onKicked, onConnectionState } = {}) {
      const cleanCode = String(rawCode || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
      if (cleanCode.length !== 4) {
        throw new Error("يرجى إدخال رمز الغرفة المكوّن من 4 أحرف إنجليزية.");
      }

      this.disconnect();
      const { sdk, db, uid } = await this._ensureInitialized("player");
      const { ref, get, onValue } = sdk.dbMod;

      const metaSnap = await get(ref(db, `feudRooms/${cleanCode}/meta`));
      if (!metaSnap.exists()) {
        throw new Error(`الغرفة «${cleanCode}» غير موجودة أو تم إغلاقها.`);
      }

      this._role = "player";
      this.roomCode = cleanCode;
      this._kicked = false;

      this._watchConnected(sdk, db, onConnectionState);

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${cleanCode}/publicState`), (snap) => {
          if (typeof onPublicState === "function") onPublicState(snap.val() || null);
        })
      );

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${cleanCode}/players`), (snap) => {
          if (typeof onPlayers === "function") onPlayers(snap.val() || {});
        })
      );

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${cleanCode}/buzzLock`), (snap) => {
          if (typeof onBuzzLock === "function") onBuzzLock(snap.val() || null);
        })
      );

      this._unsubs.push(
        onValue(ref(db, `feudRooms/${cleanCode}/kicked/${uid}`), (snap) => {
          if (snap.val() === true) {
            this._kicked = true;
            if (typeof onKicked === "function") onKicked();
          }
        })
      );

      return { roomCode: cleanCode, uid };
    }

    async registerPlayer({ name, teamIdx = 0 }) {
      if (this._role !== "player" || !this.roomCode || !this._sdk || !this._db || !this._uid) {
        return { ok: false, error: "لم يتم الاتصال بالغرفة بعد." };
      }
      const cleanName = String(name || "").trim().slice(0, 24);
      if (!cleanName) return { ok: false, error: "يرجى كتابة اسمك أولاً." };
      const cleanTeamIdx = Number(teamIdx) === 1 ? 1 : 0;

      const { ref, set, onDisconnect, serverTimestamp } = this._sdk.dbMod;
      const pRef = ref(this._db, `feudRooms/${this.roomCode}/players/${this._uid}`);
      try {
        await set(pRef, {
          uid: this._uid,
          name: cleanName,
          teamIdx: cleanTeamIdx,
          online: true,
          joinedAt: serverTimestamp()
        });
        await onDisconnect(pRef).remove();
        this._lastPlayerProfile = { name: cleanName, teamIdx: cleanTeamIdx };
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err && err.message) || "تعذّر تسجيل الدخول في الغرفة." };
      }
    }

    /**
     * ضغط الجرس في مرحلة المواجهة باستخدام runTransaction لمنع تضارب الضغطات المتزامنة
     */
    async triggerBuzz({ name, teamIdx = 0, roundKey = "" }) {
      if (!this.roomCode || !this._sdk || !this._db || !this._uid) {
        return { ok: false, won: false, reason: "not-connected" };
      }
      const { ref, runTransaction } = this._sdk.dbMod;
      const buzzRef = ref(this._db, `feudRooms/${this.roomCode}/buzzLock`);
      const cleanName = String(name || "لاعب").trim().slice(0, 24);
      const cleanTeamIdx = Number(teamIdx) === 1 ? 1 : 0;

      try {
        const txResult = await runTransaction(buzzRef, (current) => {
          // إذا كان الجرس مقفلاً بالفعل أو سبقنا لاعب آخر، نلغي المعاملة فوراً
          if (current && current.locked === true) {
            return;
          }
          if (roundKey && current && current.roundKey && current.roundKey !== roundKey) {
            return;
          }
          return {
            locked: true,
            roundKey: roundKey || (current && current.roundKey) || "",
            uid: this._uid,
            name: cleanName,
            teamIdx: cleanTeamIdx,
            ts: Date.now()
          };
        });

        const val = txResult && txResult.snapshot ? txResult.snapshot.val() : null;
        const won = Boolean(txResult && txResult.committed && val && val.uid === this._uid);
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
