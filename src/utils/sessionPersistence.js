/**
 * وحدة الحفظ والاستعادة الموحّدة لأطوار اللعب (Unified Session Persistence — منصة تعليلة)
 * - تحفظ تقدم أطوار اللعب في localStorage مع طابع زمني وصلاحية افتراضية 6 ساعات (TTL)
 * - تستخدم AlMaidanSafari.safeStorage* عند توفره للتوافق التام مع iOS Safari ووضع التصفح الخاص
 * - توفّر save / load / clear / getLatestActiveSession لاستئناف آخر لعبة غير مكتملة بعد الخروج أو تحديث الصفحة
 */
(function () {
  "use strict";

  const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000; // 6 ساعات
  const KEY_PREFIX = "taaleelah_mode_session_";
  const KEY_SUFFIX = "_v1";
  const SCHEMA_VERSION = 1;
  const TOURNAMENT_LEGACY_KEY = "seen-jeem-tournament-v1";

  const MODE_META = Object.freeze({
    "family-feud": { label: "تحدي الجمهور", icon: "🎤" },
    "bara-salfa": { label: "برا السالفة", icon: "🕵️" },
    mafia: { label: "المافيا", icon: "🌙" },
    "audio-challenge": { label: "تحدي الصوت", icon: "🎵" },
    "quiz-race": { label: "تحدي الكل", icon: "🏁" },
    charades: { label: "من غير كلام", icon: "🎭" },
    blitz: { label: "جولة البرق", icon: "⚡" },
    tournament: { label: "نظام البطولة", icon: "🏆" }
  });

  const KNOWN_MODES = Object.keys(MODE_META);

  function storageKeyFor(modeKey) {
    return `${KEY_PREFIX}${String(modeKey || "").trim()}${KEY_SUFFIX}`;
  }

  function safeGet(key) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageGet === "function") {
        return window.AlMaidanSafari.safeStorageGet("local", key, null);
      }
    } catch (_e) {}
    try {
      return localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageSet === "function") {
        return Boolean(window.AlMaidanSafari.safeStorageSet("local", key, value));
      }
    } catch (_e) {}
    try {
      localStorage.setItem(key, String(value));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageRemove === "function") {
        return Boolean(window.AlMaidanSafari.safeStorageRemove("local", key));
      }
    } catch (_e) {}
    try {
      localStorage.removeItem(key);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function getModeMeta(modeKey) {
    const clean = String(modeKey || "").trim();
    return MODE_META[clean] || { label: clean || "اللعبة", icon: "🎮" };
  }

  function clearExpiredEntries() {
    const now = Date.now();
    KNOWN_MODES.forEach((mk) => {
      try {
        const raw = safeGet(storageKeyFor(mk));
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || (Number(parsed.expiresAt) > 0 && now > Number(parsed.expiresAt))) {
          safeRemove(storageKeyFor(mk));
        }
      } catch (_e) {
        safeRemove(storageKeyFor(mk));
      }
    });
  }

  /**
   * حفظ حالة طور لعب مع صلاحية زمنية (افتراضياً 6 ساعات)
   */
  function save(modeKey, stateObj, ttlMs = DEFAULT_TTL_MS) {
    const cleanKey = String(modeKey || "").trim();
    if (!cleanKey || !stateObj || typeof stateObj !== "object") return false;
    const now = Date.now();
    const cleanTtl = Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0 ? Math.floor(Number(ttlMs)) : DEFAULT_TTL_MS;
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      modeKey: cleanKey,
      savedAt: now,
      expiresAt: now + cleanTtl,
      state: stateObj
    };
    let serialized = "";
    try {
      serialized = JSON.stringify(payload);
    } catch (_err) {
      return false;
    }

    const key = storageKeyFor(cleanKey);
    if (safeSet(key, serialized)) return true;

    // محاولة تنظيف الجلسات المنتهية ثم إعادة الحفظ عند امتلاء المساحة
    clearExpiredEntries();
    return safeSet(key, serialized);
  }

  /**
   * قراءة مغلّف الجلسة الكامل لطور معيّن مع التحقق من الصلاحية
   */
  function loadEnvelope(modeKey) {
    const cleanKey = String(modeKey || "").trim();
    if (!cleanKey) return null;
    try {
      const raw = safeGet(storageKeyFor(cleanKey));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        typeof parsed !== "object" ||
        parsed.schemaVersion !== SCHEMA_VERSION ||
        !parsed.state ||
        typeof parsed.state !== "object"
      ) {
        safeRemove(storageKeyFor(cleanKey));
        return null;
      }
      const now = Date.now();
      const expiresAt = Number(parsed.expiresAt) || 0;
      if (expiresAt > 0 && now > expiresAt) {
        safeRemove(storageKeyFor(cleanKey));
        return null;
      }
      const meta = getModeMeta(cleanKey);
      return {
        modeKey: cleanKey,
        label: meta.label,
        icon: meta.icon,
        savedAt: Number(parsed.savedAt) || now,
        expiresAt,
        state: parsed.state
      };
    } catch (_err) {
      safeRemove(storageKeyFor(cleanKey));
      return null;
    }
  }

  /**
   * قراءة كائن الحالة المحفوظ لطور معيّن (أو null إذا لم يوجد أو انتهت صلاحيته)
   */
  function load(modeKey) {
    const env = loadEnvelope(modeKey);
    return env ? env.state : null;
  }

  /**
   * مسح الحالة المحفوظة لطور معيّن
   */
  function clear(modeKey) {
    const cleanKey = String(modeKey || "").trim();
    if (!cleanKey) return false;
    return safeRemove(storageKeyFor(cleanKey));
  }

  /**
   * فحص البطولة المحفوظة في مفتاح seen-jeem-tournament-v1 كاحتياط متكامل
   */
  function loadLegacyTournamentEnvelope() {
    try {
      const raw = safeGet(TOURNAMENT_LEGACY_KEY);
      if (!raw) return null;
      const t = JSON.parse(raw);
      if (!t || typeof t !== "object" || !Array.isArray(t.teams) || !Array.isArray(t.matches)) return null;
      if (t.championId || t.status === "completed") return null;
      const hasPending = t.matches.some((m) => m && m.status !== "completed");
      if (!hasPending) return null;
      const ts = Number(t.updatedAt || t.createdAt) || Date.now();
      if (Date.now() - ts > DEFAULT_TTL_MS) return null;
      const meta = getModeMeta("tournament");
      return {
        modeKey: "tournament",
        label: meta.label,
        icon: meta.icon,
        savedAt: ts,
        expiresAt: ts + DEFAULT_TTL_MS,
        state: {
          tournamentId: t.id || "",
          name: t.name || "بطولة جارية",
          type: t.type || "knockout",
          teamsCount: t.teams.length,
          completedMatches: t.matches.filter((m) => m && m.status === "completed").length,
          totalMatches: t.matches.length
        }
      };
    } catch (_e) {
      return null;
    }
  }

  /**
   * إرجاع أحدث جلسة نشطة غير منتهية عبر جميع أطوار اللعب (أو null)
   */
  function getLatestActiveSession() {
    let latest = null;
    KNOWN_MODES.forEach((mk) => {
      const env = loadEnvelope(mk);
      if (!env) return;
      if (!latest || env.savedAt > latest.savedAt) {
        latest = env;
      }
    });

    // إذا لم تُسجَّل البطولة في الغلاف الموحّد بعد وكانت هناك بطولة جارية في المفتاح الأصلي
    const hasTournamentEnv = Boolean(loadEnvelope("tournament"));
    if (!hasTournamentEnv) {
      const legacyT = loadLegacyTournamentEnvelope();
      if (legacyT && (!latest || legacyT.savedAt > latest.savedAt)) {
        latest = legacyT;
      }
    }

    return latest;
  }

  const api = {
    DEFAULT_TTL_MS,
    MODE_META,
    save,
    load,
    loadEnvelope,
    clear,
    getLatestActiveSession,
    getModeMeta,
    clearExpiredEntries
  };

  window.TaaleelahSessionPersistence = api;
  window.SeenJeemSessionPersistence = api;
})();
