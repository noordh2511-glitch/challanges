/**
 * مشغّل المذيع الصوتي العربي الخفيف لوضع اللعب العادي (سين جيم / التحدي الثقافي)
 * --------------------------------------------------------------------------
 * - وحدة مستقلة وخفيفة (لا تحمّل حزمة تعليلة TV أو Web Audio الثقيلة).
 * - تستدعي دالة السحابة speakTvQuestion بنمط studio مع توثيق Firebase Auth.
 * - تحتفظ بكاش LRU في الذاكرة (Map بحد أقصى 60 عنصراً) لعدم تكرار الطلب لنفس السؤال.
 * - توقف الطلب الجاري والصوت فوراً (AbortController + إيقاف Audio) عند الإيقاف أو كشف الإجابة أو إغلاق/تبديل السؤال.
 * - تحفظ خيار «قراءة تلقائية» في localStorage (افتراضياً OFF).
 */
(function (global) {
  "use strict";

  const TTS_ENDPOINT = "https://europe-west1-seen-jeem-ad984.cloudfunctions.net/speakTvQuestion";
  const MIN_TEXT_LENGTH = 2;
  const MAX_TEXT_LENGTH = 350;
  const MAX_CACHE_ENTRIES = 60;
  const FETCH_TIMEOUT_MS = 16000;
  const PLAYBACK_WATCHDOG_MS = 45000;
  const AUTO_READ_STORAGE_KEY = "taaleelah_tts_auto_read_v1";

  function sanitizeText(rawText) {
    let text = String(rawText || "")
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, " ")
      .replace(/\b(?:https?:\/\/|www\.)[^\s<>"')\]}]+/gi, " ")
      .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\uFE0F\uFEFF]/g, " ");
    try {
      text = text.replace(/\p{Extended_Pictographic}/gu, " ");
    } catch (_reErr) {
      text = text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/g, " ");
    }
    return text
      .replace(/[*_`~#|\\^{}\[\]<>@$=]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT_LENGTH)
      .trim();
  }

  function base64ToPlaybackUrl(base64Str, mimeType) {
    const cleanB64 = String(base64Str || "").trim();
    if (!cleanB64) return { url: "", isBlob: false };
    const safeMime = String(mimeType || "audio/mpeg").trim() || "audio/mpeg";
    try {
      if (
        typeof atob === "function" &&
        typeof Uint8Array === "function" &&
        typeof Blob === "function" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const bin = atob(cleanB64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: safeMime });
        return { url: URL.createObjectURL(blob), isBlob: true };
      }
    } catch (_err) {}
    return { url: `data:${safeMime};base64,${cleanB64}`, isBlob: false };
  }

  function getTodayKey() {
    try {
      return new Date().toISOString().slice(0, 10);
    } catch (_e) {
      return "";
    }
  }

  class TaaleelahTtsPlayer {
    constructor() {
      this._cache = new Map();
      this._audio = null;
      this._abortCtrl = null;
      this._timeoutId = null;
      this._watchdogId = null;
      this._seq = 0;
      this._loading = false;
      this._speaking = false;
      this._rateLimitedDate = "";
      this._remaining = null;
      this._lastError = "";
      this._activeKey = "";
      this._listeners = new Set();
      this._autoRead = this._loadAutoReadPref();
      this._pagehideBound = false;
    }

    _loadAutoReadPref() {
      try {
        if (global && global.localStorage && typeof global.localStorage.getItem === "function") {
          return global.localStorage.getItem(AUTO_READ_STORAGE_KEY) === "1";
        }
      } catch (_err) {}
      return false;
    }

    _saveAutoReadPref(val) {
      try {
        if (global && global.localStorage && typeof global.localStorage.setItem === "function") {
          global.localStorage.setItem(AUTO_READ_STORAGE_KEY, val ? "1" : "0");
        }
      } catch (_err) {}
    }

    getAutoRead() {
      return Boolean(this._autoRead);
    }

    setAutoRead(enabled) {
      const next = Boolean(enabled);
      if (this._autoRead === next) return next;
      this._autoRead = next;
      this._saveAutoReadPref(next);
      this._notify();
      return next;
    }

    toggleAutoRead() {
      return this.setAutoRead(!this._autoRead);
    }

    _isRateLimitedToday() {
      if (!this._rateLimitedDate) return false;
      return this._rateLimitedDate === getTodayKey();
    }

    isLoading() {
      return Boolean(this._loading);
    }

    isSpeaking() {
      return Boolean(this._speaking);
    }

    isBusy() {
      return Boolean(this._loading || this._speaking);
    }

    getCacheSize() {
      return this._cache.size;
    }

    hasCached(text, voiceStyle = "studio") {
      const clean = sanitizeText(text);
      if (clean.length < MIN_TEXT_LENGTH) return false;
      const style = voiceStyle === "classic" ? "classic" : "studio";
      return this._cache.has(`${style}::${clean}`);
    }

    clearCache() {
      this._cache.forEach((entry) => {
        if (
          entry &&
          entry.isBlob &&
          entry.url &&
          (!this._audio || this._audio.src !== entry.url) &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          try {
            URL.revokeObjectURL(entry.url);
          } catch (_e) {}
        }
      });
      this._cache.clear();
      this._notify();
    }

    getState() {
      return {
        loading: Boolean(this._loading),
        speaking: Boolean(this._speaking),
        busy: Boolean(this._loading || this._speaking),
        autoRead: Boolean(this._autoRead),
        rateLimited: this._isRateLimitedToday(),
        remaining: this._remaining,
        lastError: this._lastError,
        cacheSize: this._cache.size
      };
    }

    onStateChange(fn) {
      if (typeof fn !== "function") return () => {};
      this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }

    _notify() {
      const snap = this.getState();
      this._listeners.forEach((fn) => {
        try {
          fn(snap);
        } catch (_err) {}
      });
    }

    _cacheSet(cacheKey, entry) {
      if (!cacheKey || !entry || !entry.url) return;
      if (this._cache.has(cacheKey)) {
        this._cache.delete(cacheKey);
      }
      while (this._cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = this._cache.keys().next().value;
        if (oldestKey === undefined) break;
        const evicted = this._cache.get(oldestKey);
        this._cache.delete(oldestKey);
        if (
          evicted &&
          evicted.isBlob &&
          evicted.url &&
          (!this._audio || this._audio.src !== evicted.url) &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          try {
            URL.revokeObjectURL(evicted.url);
          } catch (_e) {}
        }
      }
      this._cache.set(cacheKey, entry);
    }

    _cacheGet(cacheKey) {
      if (!this._cache.has(cacheKey)) return null;
      const entry = this._cache.get(cacheKey);
      // تحديث ترتيب LRU عند الاستخدام المتكرر
      this._cache.delete(cacheKey);
      this._cache.set(cacheKey, entry);
      return entry;
    }

    _pickLoadedAuthUser() {
      if (!global) return null;
      const pick = (u) => (u && u.uid && typeof u.getIdToken === "function" ? u : null);
      const cloud = global.SeenJeemCloudSync;
      const platform = global.AlMaidanPlatform;
      const rtSync = global.SeenJeemRealtime;
      const users = [
        cloud && cloud._user,
        cloud && cloud._auth && cloud._auth.currentUser,
        platform && platform._auth && platform._auth.currentUser,
        rtSync && rtSync._auth && rtSync._auth.currentUser
      ]
        .map(pick)
        .filter(Boolean);
      return users.find((u) => !u.isAnonymous) || users[0] || null;
    }

    async _resolveAuthUser({ allowAnonymous = true } = {}) {
      let chosen = this._pickLoadedAuthUser();
      if (chosen) return chosen;

      const pick = (u) => (u && u.uid && typeof u.getIdToken === "function" ? u : null);

      const waitServiceAuth = async (svc, fnName, arg) => {
        if (!svc || typeof svc[fnName] !== "function") return null;
        try {
          const res = arg !== undefined ? await svc[fnName](arg) : await svc[fnName]();
          if (res && res.auth && typeof res.auth.authStateReady === "function") {
            try {
              await res.auth.authStateReady();
            } catch (_e0) {}
          }
          return (
            pick(res && res.auth && res.auth.currentUser) ||
            pick(svc._auth && svc._auth.currentUser) ||
            pick(svc._user)
          );
        } catch (_err) {
          return null;
        }
      };

      // 1) التحقق أولاً من أي جلسة مسجّلة حالياً دون إجبار تسجيل مجهول
      chosen =
        (await waitServiceAuth(global.SeenJeemCloudSync, "_ensureFirebase")) ||
        (await waitServiceAuth(global.AlMaidanPlatform, "ensureReady", { requireAuth: false }));

      // 2) إذا لم يوجد مستخدم مسجّل، محاولة التسجيل المجهول عبر AlMaidanPlatform عند توفره
      if (!chosen && allowAnonymous && global.AlMaidanPlatform) {
        chosen = await waitServiceAuth(global.AlMaidanPlatform, "ensureReady", { requireAuth: true });
      }

      return chosen || null;
    }

    async _getIdToken({ allowAnonymous = true, forceRefresh = false } = {}) {
      const user = await this._resolveAuthUser({ allowAnonymous });
      if (!user) return "";
      try {
        const token = await user.getIdToken(Boolean(forceRefresh));
        return typeof token === "string" ? token.trim() : "";
      } catch (_err) {
        return "";
      }
    }

    stop() {
      this._seq += 1;

      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }
      if (this._watchdogId) {
        clearTimeout(this._watchdogId);
        this._watchdogId = null;
      }
      if (this._abortCtrl) {
        try {
          this._abortCtrl.abort();
        } catch (_e) {}
        this._abortCtrl = null;
      }
      if (this._audio) {
        const audio = this._audio;
        audio.onended = null;
        audio.onerror = null;
        audio.onplay = null;
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch (_e) {}
      }

      const changed = Boolean(this._loading || this._speaking);
      this._loading = false;
      this._speaking = false;
      this._activeKey = "";
      if (changed) {
        this._notify();
      }
    }

    _playUrl(playbackUrl, mySeq, meta) {
      return new Promise((resolve) => {
        if (mySeq !== this._seq || !playbackUrl || typeof Audio === "undefined") {
          if (mySeq === this._seq) {
            this._loading = false;
            this._speaking = false;
            this._activeKey = "";
            this._notify();
          }
          resolve({ ok: false, reason: "aborted" });
          return;
        }

        if (!this._audio) {
          this._audio = new Audio();
          this._audio.preload = "auto";
        }
        const audio = this._audio;
        let finished = false;

        const finish = (reason) => {
          if (finished) return;
          finished = true;
          if (this._watchdogId) {
            clearTimeout(this._watchdogId);
            this._watchdogId = null;
          }
          audio.onended = null;
          audio.onerror = null;
          audio.onplay = null;
          if (mySeq === this._seq) {
            this._loading = false;
            this._speaking = false;
            this._activeKey = "";
            this._notify();
          }
          if (meta && typeof meta.onEnd === "function") {
            try {
              meta.onEnd({ reason });
            } catch (_e) {}
          }
        };

        try {
          audio.onended = null;
          audio.onerror = null;
          audio.onplay = null;
          audio.pause();
          if (audio.src !== playbackUrl) {
            audio.src = playbackUrl;
          }
          audio.currentTime = 0;
          audio.muted = false;
          audio.volume = 1;
        } catch (_e) {}

        this._loading = false;
        this._speaking = true;
        this._notify();

        audio.onended = () => finish("ended");
        audio.onerror = () => finish("audio_error");

        this._watchdogId = setTimeout(() => {
          finish("watchdog");
        }, PLAYBACK_WATCHDOG_MS);

        try {
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise
              .then(() => {
                if (mySeq !== this._seq) {
                  try {
                    audio.pause();
                    audio.currentTime = 0;
                  } catch (_e) {}
                  resolve({ ok: false, reason: "aborted" });
                  return;
                }
                if (meta && typeof meta.onStart === "function") {
                  try {
                    meta.onStart();
                  } catch (_e) {}
                }
                resolve({
                  ok: true,
                  cached: Boolean(meta && meta.cached),
                  remaining: this._remaining
                });
              })
              .catch((err) => {
                const name = String((err && err.name) || "");
                const reason = name === "NotAllowedError" ? "autoplay_blocked" : "play_error";
                finish(reason);
                resolve({ ok: false, reason });
              });
          } else {
            if (meta && typeof meta.onStart === "function") {
              try {
                meta.onStart();
              } catch (_e) {}
            }
            resolve({
              ok: true,
              cached: Boolean(meta && meta.cached),
              remaining: this._remaining
            });
          }
        } catch (_err) {
          finish("play_error");
          resolve({ ok: false, reason: "play_error" });
        }
      });
    }

    async _postSpeakRequest(cleanText, voiceStyle, idToken, mySeq) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      this._abortCtrl = controller;
      if (controller) {
        this._timeoutId = setTimeout(() => {
          try {
            controller.abort();
          } catch (_e) {}
        }, FETCH_TIMEOUT_MS);
      }

      try {
        const response = await fetch(TTS_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            text: cleanText,
            voiceStyle
          }),
          signal: controller ? controller.signal : undefined
        });
        return response;
      } finally {
        if (this._timeoutId) {
          clearTimeout(this._timeoutId);
          this._timeoutId = null;
        }
        if (this._abortCtrl === controller) {
          this._abortCtrl = null;
        }
      }
    }

    async speak(text, opts) {
      const options = opts && typeof opts === "object" ? opts : {};
      const cleanText = sanitizeText(text);
      if (cleanText.length < MIN_TEXT_LENGTH) {
        return { ok: false, reason: "invalid_text" };
      }

      if (!this._pagehideBound && global && typeof global.addEventListener === "function") {
        this._pagehideBound = true;
        global.addEventListener("pagehide", () => this.stop());
      }

      // إيقاف أي قراءة أو طلب سابق فوراً قبل البدء
      this.stop();
      const mySeq = this._seq;
      const voiceStyle = options.voiceStyle === "classic" ? "classic" : "studio";
      const cacheKey = `${voiceStyle}::${cleanText}`;
      this._activeKey = cacheKey;

      // 1) التحقق من الكاش في الذاكرة أولاً (صفر طلبات شبكة عند الإعادة)
      const cached = this._cacheGet(cacheKey);
      if (cached && cached.url) {
        return this._playUrl(cached.url, mySeq, {
          cached: true,
          onStart: options.onStart,
          onEnd: options.onEnd
        });
      }

      // 2) التحقق من الاتصال والحد اليومي ودعم المتصفح
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        this._lastError = "offline";
        return { ok: false, reason: "offline" };
      }
      if (this._isRateLimitedToday() && !options.force) {
        this._lastError = "rate_limited";
        return { ok: false, reason: "rate_limited", status: 429, remaining: 0 };
      }
      if (typeof fetch !== "function" || typeof Audio === "undefined") {
        this._lastError = "unsupported";
        return { ok: false, reason: "unsupported" };
      }

      this._loading = true;
      this._lastError = "";
      this._notify();

      try {
        let idToken = await this._getIdToken({ allowAnonymous: true, forceRefresh: false });
        if (mySeq !== this._seq) {
          return { ok: false, reason: "aborted" };
        }
        if (!idToken) {
          this._loading = false;
          this._activeKey = "";
          this._lastError = "auth_required";
          this._notify();
          return { ok: false, reason: "auth_required", status: 401 };
        }

        let response = await this._postSpeakRequest(cleanText, voiceStyle, idToken, mySeq);
        if (mySeq !== this._seq) {
          return { ok: false, reason: "aborted" };
        }

        // في حال انتهاء صلاحية التوكن (401)، محاولة تحديث التوكن مرة واحدة فقط
        if (response.status === 401) {
          const refreshedToken = await this._getIdToken({ allowAnonymous: false, forceRefresh: true });
          if (mySeq !== this._seq) {
            return { ok: false, reason: "aborted" };
          }
          if (refreshedToken && refreshedToken !== idToken) {
            idToken = refreshedToken;
            response = await this._postSpeakRequest(cleanText, voiceStyle, idToken, mySeq);
            if (mySeq !== this._seq) {
              return { ok: false, reason: "aborted" };
            }
          }
        }

        if (response.status === 401) {
          this._loading = false;
          this._activeKey = "";
          this._lastError = "auth_required";
          this._notify();
          return { ok: false, reason: "auth_required", status: 401 };
        }

        if (response.status === 429) {
          this._rateLimitedDate = getTodayKey();
          this._remaining = 0;
          this._loading = false;
          this._activeKey = "";
          this._lastError = "rate_limited";
          this._notify();
          return { ok: false, reason: "rate_limited", status: 429, remaining: 0 };
        }

        if (!response.ok) {
          this._loading = false;
          this._activeKey = "";
          this._lastError = `http_${response.status}`;
          this._notify();
          return { ok: false, reason: "http_error", status: response.status };
        }

        let data = null;
        try {
          data = await response.json();
        } catch (_parseErr) {
          data = null;
        }

        if (mySeq !== this._seq) {
          return { ok: false, reason: "aborted" };
        }

        if (!data || !data.ok || typeof data.audioBase64 !== "string" || !data.audioBase64.trim()) {
          this._loading = false;
          this._activeKey = "";
          this._lastError = "invalid_payload";
          this._notify();
          return { ok: false, reason: "invalid_payload" };
        }

        if (typeof data.remaining === "number" && Number.isFinite(data.remaining)) {
          this._remaining = data.remaining;
        }

        const playback = base64ToPlaybackUrl(data.audioBase64, data.mimeType || "audio/mpeg");
        if (!playback.url) {
          this._loading = false;
          this._activeKey = "";
          this._lastError = "decode_failed";
          this._notify();
          return { ok: false, reason: "decode_failed" };
        }

        this._cacheSet(cacheKey, {
          url: playback.url,
          isBlob: playback.isBlob,
          voiceUsed: data.voiceUsed || "",
          createdAt: Date.now()
        });

        return this._playUrl(playback.url, mySeq, {
          cached: false,
          onStart: options.onStart,
          onEnd: options.onEnd
        });
      } catch (err) {
        if (this._timeoutId) {
          clearTimeout(this._timeoutId);
          this._timeoutId = null;
        }
        if (mySeq !== this._seq || (err && err.name === "AbortError")) {
          if (mySeq === this._seq) {
            this._loading = false;
            this._activeKey = "";
            this._notify();
          }
          return { ok: false, reason: "aborted" };
        }
        this._loading = false;
        this._activeKey = "";
        this._lastError = "network_error";
        this._notify();
        return { ok: false, reason: "network_error" };
      }
    }
  }

  const instance = new TaaleelahTtsPlayer();
  instance.sanitizeText = sanitizeText;
  instance.ENDPOINT = TTS_ENDPOINT;
  instance.MAX_CACHE_ENTRIES = MAX_CACHE_ENTRIES;
  instance.AUTO_READ_STORAGE_KEY = AUTO_READ_STORAGE_KEY;

  global.TaaleelahTtsPlayer = instance;
})(typeof window !== "undefined" ? window : globalThis);
