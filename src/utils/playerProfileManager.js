/**
 * مدير بروفايل اللاعبين الموحّد (Player Profile Manager — Pack 16 / v2)
 * - يدعم الحساب المسجّل بحساب Google عبر /users/{uid}/profile مع الحفاظ الكامل على البيانات المحلية
 * - بيانات قابلة للتعديل: الاسم المعروض، اللقب، الصورة الرمزية (صورة Google أو 16 أفاتاراً)،
 *   لون الإطار المفضّل، وتفضيلات الثيم والصوت والاهتزاز (Haptics).
 * - حساب تلقائي للمستوى واللقب (Rank & XP)، آخر 10 جولات، والأوسمة التحفيزية الـ 6 عبر جميع الألعاب.
 */
(function () {
  "use strict";

  const PROFILE_STORAGE_KEY = "seen-jeem-profile-v1";
  const HAPTICS_STORAGE_KEY = "almaidan_haptics_enabled_v1";

  const AVATAR_PRESETS = Object.freeze([
    "🎯", "🦁", "🦊", "🐺",
    "🦅", "🐉", "👑", "🎭",
    "🕵️", "🧙", "🚀", "⚡",
    "🎵", "🏆", "🌟", "🦉"
  ]);

  const COLOR_PRESETS = Object.freeze([
    "#22d3ee",
    "#fbbf24",
    "#34d399",
    "#e879f9",
    "#fb7185",
    "#60a5fa",
    "#f97316",
    "#a78bfa"
  ]);

  const TITLE_PRESETS_META = Object.freeze([
    { id: "smart", label: "اللاعب الذكي", icon: "brain", source: "preset" },
    { id: "detective", label: "المحقق", icon: "detective", source: "preset" },
    { id: "night-king", label: "ملك السهرة", icon: "crown", source: "preset" },
    { id: "sniper", label: "قناص النقاط", icon: "crosshair", source: "preset" },
    { id: "camo", label: "سيد التمويه", icon: "mask", source: "preset" },
    { id: "quiz-champ", label: "بطل المسابقات", icon: "trophy", source: "preset" },
    { id: "round-star", label: "نجم الجولة", icon: "star", source: "preset" },
    { id: "challenger", label: "عاشق التحدي", icon: "flame", source: "preset" }
  ]);

  const TITLE_PRESETS = Object.freeze(TITLE_PRESETS_META.map((t) => t.label));

  const EARNED_TITLE_META_MAP = Object.freeze({
    "متسابق نشيط": { id: "rank-2", icon: "zap", source: "rank", hint: "المستوى 2" },
    "محترف تعليلة": { id: "rank-3", icon: "flame", source: "rank", hint: "المستوى 3" },
    "أسطورة التحدي": { id: "rank-4", icon: "crown", source: "rank", hint: "المستوى 4+" },
    "بطل الجولة": { id: "badge-round-champion", icon: "trophy", source: "earned", hint: "حقق أول فوز" },
    "مدمن تحديات": { id: "badge-challenge-addict", icon: "flame", source: "earned", hint: "أكمل 10 جولات" },
    "صانع محتوى": { id: "badge-content-creator", icon: "sparkles", source: "earned", hint: "انشر فئة مقترحة" },
    "خبير تحدي الجمهور": { id: "badge-feud-expert", icon: "mic", source: "earned", hint: "5 جولات تحدي الجمهور" },
    "متعدد المواهب": { id: "badge-multi-talented", icon: "star", source: "earned", hint: "جرّب 3 ألعاب مختلفة" },
    "مثابر اليومي": { id: "daily-streak-3", icon: "calendar", source: "earned", hint: "سلسلة 3 أيام بالتحدي اليومي" },
    "بطل السلسلة": { id: "daily-streak-7", icon: "medal", source: "earned", hint: "سلسلة 7 أيام بالتحدي اليومي" }
  });

  function sanitizePlayerTitle(raw) {
    if (typeof raw !== "string") return "";
    return raw
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 26);
  }

  function getTitleMeta(titleLabel) {
    const clean = sanitizePlayerTitle(titleLabel);
    if (!clean) {
      return { label: "", icon: "award", isEarned: false, source: "none" };
    }
    const key = normalizeArabicKey(clean);
    const earnedKeys = Object.keys(EARNED_TITLE_META_MAP);
    for (let i = 0; i < earnedKeys.length; i++) {
      const k = earnedKeys[i];
      if (normalizeArabicKey(k) === key) {
        const meta = EARNED_TITLE_META_MAP[k];
        return {
          id: meta.id,
          label: clean,
          icon: meta.icon || "medal",
          isEarned: true,
          source: meta.source || "earned"
        };
      }
    }
    const preset = TITLE_PRESETS_META.find((t) => normalizeArabicKey(t.label) === key);
    if (preset) {
      return {
        id: preset.id,
        label: clean,
        icon: preset.icon || "award",
        isEarned: false,
        source: "preset"
      };
    }
    return {
      id: "custom",
      label: clean,
      icon: "award",
      isEarned: false,
      source: "custom"
    };
  }

  function readDailyChallengeStreak() {
    try {
      const raw = localStorage.getItem("taaleelah_daily_challenge_v1");
      if (!raw) return { currentStreak: 0, bestStreak: 0 };
      const parsed = JSON.parse(raw);
      return {
        currentStreak: Math.max(0, Number(parsed && parsed.currentStreak) || 0),
        bestStreak: Math.max(0, Number(parsed && parsed.bestStreak) || 0)
      };
    } catch (_err) {
      return { currentStreak: 0, bestStreak: 0 };
    }
  }

  const RANK_TIERS = Object.freeze([
    { level: 1, minXp: 0, nextXp: 100, title: "لاعب جديد", icon: "🌱" },
    { level: 2, minXp: 100, nextXp: 300, title: "متسابق نشيط", icon: "⚡" },
    { level: 3, minXp: 300, nextXp: 700, title: "محترف تعليلة", icon: "🔥" },
    { level: 4, minXp: 700, nextXp: 1200, title: "أسطورة التحدي", icon: "👑" }
  ]);

  function normalizeArabicKey(str) {
    if (typeof str !== "string") return "";
    return str
      .trim()
      .replace(/\s+/g, " ")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .toLowerCase();
  }

  function loadHapticsEnabled() {
    try {
      const raw = localStorage.getItem(HAPTICS_STORAGE_KEY);
      if (raw === null || raw === undefined) return true;
      return raw !== "0" && raw !== "false";
    } catch (_err) {
      return true;
    }
  }

  function saveHapticsEnabled(enabled) {
    try {
      localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? "1" : "0");
    } catch (_err) {}
  }

  // أداة موحّدة للاهتزاز (Haptics) محترمة لإعدادات اللاعب
  const HapticsHelper = {
    isEnabled() {
      return loadHapticsEnabled();
    },
    setEnabled(val) {
      const next = Boolean(val);
      saveHapticsEnabled(next);
      if (window.SeenJeemProfile && typeof window.SeenJeemProfile.updateProfile === "function") {
        window.SeenJeemProfile.updateProfile({ hapticsEnabled: next });
      }
      if (next) this.vibrate(25);
      return next;
    },
    vibrate(pattern = 25) {
      if (!loadHapticsEnabled()) return false;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(pattern);
          return true;
        }
      } catch (_err) {}
      return false;
    }
  };
  window.AlMaidanHaptics = HapticsHelper;

  function createDefaultProfile() {
    return {
      displayName: "لاعب جديد",
      title: "اللاعب الذكي",
      avatarType: "emoji", // "emoji" | "google"
      avatarEmoji: "🎯",
      avatarPhotoUrl: "",
      accentColor: "#22d3ee",
      preferredTheme: "original",
      soundEnabled: true,
      hapticsEnabled: loadHapticsEnabled(),
      updatedAt: 0
    };
  }

  function sanitizeProfile(raw, fallback = createDefaultProfile()) {
    const src = raw && typeof raw === "object" ? raw : {};
    const validThemes = new Set(["original", "retro", "majlis"]);
    const displayName =
      typeof src.displayName === "string" && src.displayName.trim()
        ? src.displayName.trim().slice(0, 26)
        : fallback.displayName;
    const title =
      typeof src.title === "string" ? src.title.trim().slice(0, 26) : fallback.title;
    const rawEmoji =
      typeof src.avatarEmoji === "string" && src.avatarEmoji.trim()
        ? src.avatarEmoji
        : typeof src.avatar === "string" && src.avatar.trim()
          ? src.avatar
          : "";
    const avatarEmoji = rawEmoji ? rawEmoji.trim().slice(0, 8) : fallback.avatarEmoji;
    const avatarPhotoUrl =
      typeof src.avatarPhotoUrl === "string" && /^https:\/\//i.test(src.avatarPhotoUrl.trim())
        ? src.avatarPhotoUrl.trim()
        : fallback.avatarPhotoUrl;
    const wantsGoogle =
      src.avatarType === "google" || (src.avatarType === undefined && src.useGooglePhoto === true);
    const avatarType = wantsGoogle && avatarPhotoUrl ? "google" : "emoji";
    const accentColor =
      typeof src.accentColor === "string" && /^#[0-9a-f]{3,8}$/i.test(src.accentColor.trim())
        ? src.accentColor.trim()
        : fallback.accentColor;
    const preferredTheme = validThemes.has(src.preferredTheme)
      ? src.preferredTheme
      : fallback.preferredTheme;
    const soundEnabled =
      src.soundEnabled !== undefined ? Boolean(src.soundEnabled) : fallback.soundEnabled;
    const hapticsEnabled =
      src.hapticsEnabled !== undefined ? Boolean(src.hapticsEnabled) : fallback.hapticsEnabled !== false;
    const updatedAt = Number.isFinite(Number(src.updatedAt)) ? Number(src.updatedAt) : Date.now();

    return {
      displayName,
      title,
      avatarType,
      avatarEmoji,
      avatarPhotoUrl,
      accentColor,
      preferredTheme,
      soundEnabled,
      hapticsEnabled,
      updatedAt
    };
  }

  function computeRankFromXp(xp) {
    const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
    if (safeXp < 100) {
      return {
        level: 1,
        levelTitle: RANK_TIERS[0].title,
        levelIcon: RANK_TIERS[0].icon,
        nextRankTitle: RANK_TIERS[1].title,
        xp: safeXp,
        nextRankXp: 100,
        remainingXp: 100 - safeXp,
        progressPct: Math.min(100, Math.round((safeXp / 100) * 100))
      };
    }
    if (safeXp < 300) {
      return {
        level: 2,
        levelTitle: RANK_TIERS[1].title,
        levelIcon: RANK_TIERS[1].icon,
        nextRankTitle: RANK_TIERS[2].title,
        xp: safeXp,
        nextRankXp: 300,
        remainingXp: 300 - safeXp,
        progressPct: Math.min(100, Math.round(((safeXp - 100) / 200) * 100))
      };
    }
    if (safeXp < 700) {
      return {
        level: 3,
        levelTitle: RANK_TIERS[2].title,
        levelIcon: RANK_TIERS[2].icon,
        nextRankTitle: RANK_TIERS[3].title,
        xp: safeXp,
        nextRankXp: 700,
        remainingXp: 700 - safeXp,
        progressPct: Math.min(100, Math.round(((safeXp - 300) / 400) * 100))
      };
    }
    const extraLevels = Math.floor((safeXp - 700) / 400);
    const level = 4 + extraLevels;
    const tierBase = 700 + extraLevels * 400;
    const tierNext = tierBase + 400;
    return {
      level,
      levelTitle: RANK_TIERS[3].title,
      levelIcon: RANK_TIERS[3].icon,
      nextRankTitle: `أسطورة المستوى ${level + 1}`,
      xp: safeXp,
      nextRankXp: tierNext,
      remainingXp: tierNext - safeXp,
      progressPct: Math.min(100, Math.round(((safeXp - tierBase) / 400) * 100))
    };
  }

  class PlayerProfileManager {
    constructor() {
      this._profile = this._loadLocal();
      this._listeners = new Set();
    }

    _loadLocal() {
      try {
        const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
        if (!raw) return createDefaultProfile();
        return sanitizeProfile(JSON.parse(raw));
      } catch (_err) {
        return createDefaultProfile();
      }
    }

    _saveLocal() {
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this._profile));
      } catch (_err) {}
    }

    onChange(cb) {
      if (typeof cb === "function") this._listeners.add(cb);
      return () => this._listeners.delete(cb);
    }

    _emit() {
      const snap = this.getProfile();
      this._listeners.forEach((cb) => {
        try {
          cb(snap);
        } catch (_err) {}
      });
    }

    getProfile() {
      return { ...this._profile };
    }

    /**
     * تحديث بيانات البروفايل محلياً وجدولة حفظها في حساب اللاعب
     */
    updateProfile(patch = {}, { syncRemote = true } = {}) {
      const next = sanitizeProfile(
        {
          ...this._profile,
          ...patch,
          updatedAt: Date.now()
        },
        this._profile
      );
      this._profile = next;
      saveHapticsEnabled(next.hapticsEnabled !== false);
      this._saveLocal();
      this._emit();

      if (syncRemote && window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.saveUserProfile === "function") {
        window.SeenJeemCloudSync.saveUserProfile(next).catch(() => {});
      }
      return this.getProfile();
    }

    /**
     * تطبيق البروفايل القادم من حساب Google (مع دمج لطيف يحفظ الأحدث)
     */
    mergeRemoteProfile(remoteProfile, googleUser = null) {
      const local = this._profile;
      const gName =
        googleUser && typeof googleUser.displayName === "string" && googleUser.displayName.trim()
          ? googleUser.displayName.trim().slice(0, 26)
          : "";
      const gPhoto =
        googleUser && typeof googleUser.photoURL === "string" && /^https:\/\//i.test(googleUser.photoURL.trim())
          ? googleUser.photoURL.trim()
          : "";

      if (remoteProfile && typeof remoteProfile === "object") {
        const remTs = Number(remoteProfile.updatedAt) || 0;
        const locTs = Number(local.updatedAt) || 0;
        const base = remTs >= locTs ? remoteProfile : local;
        this._profile = sanitizeProfile(
          {
            ...base,
            avatarPhotoUrl: base.avatarPhotoUrl || gPhoto
          },
          local
        );
      } else {
        const isStillDefault = !local.updatedAt || local.displayName === "لاعب جديد";
        this._profile = sanitizeProfile(
          {
            ...local,
            displayName: isStillDefault && gName ? gName : local.displayName,
            avatarPhotoUrl: gPhoto || local.avatarPhotoUrl,
            avatarType: isStillDefault && gPhoto ? "google" : local.avatarType,
            updatedAt: local.updatedAt || Date.now()
          },
          local
        );
      }

      saveHapticsEnabled(this._profile.hapticsEnabled !== false);
      this._saveLocal();
      this._emit();
      return this.getProfile();
    }

    /**
     * هوية التعبئة التلقائية للغرف والألعاب
     */
    getRoomIdentity() {
      const p = this._profile;
      const cleanName =
        p.displayName && p.displayName !== "لاعب جديد" ? p.displayName : "";
      return {
        name: cleanName,
        avatar: p.avatarEmoji || "🎯",
        photoUrl: p.avatarType === "google" ? p.avatarPhotoUrl : "",
        color: p.accentColor || "#22d3ee",
        title: sanitizePlayerTitle(p.title || "")
      };
    }

    getSelectedTitle() {
      return sanitizePlayerTitle(this._profile.title || "");
    }

    setSelectedTitle(title, opts = {}) {
      const clean = sanitizePlayerTitle(title);
      return this.updateProfile({ title: clean }, opts);
    }

    /**
     * قائمة الألقاب المتاحة للاعب: الألقاب المكتسبة (حسب المستوى والأوسمة وسلسلة التحدي اليومي) + الألقاب الافتراضية
     */
    getAvailableTitles() {
      let stats = null;
      try {
        stats = this.computePlayerStats();
      } catch (_err) {
        stats = { level: 1, badges: [] };
      }
      const level = Number(stats && stats.level) || 1;
      const badges = Array.isArray(stats && stats.badges) ? stats.badges : [];
      const badgeUnlockedById = new Map(badges.map((b) => [b.id, Boolean(b.unlocked)]));
      const daily = readDailyChallengeStreak();
      const maxStreak = Math.max(daily.currentStreak, daily.bestStreak);

      const earnedCandidates = [
        {
          id: "rank-4",
          label: "أسطورة التحدي",
          icon: "crown",
          source: "rank",
          isEarned: true,
          unlocked: level >= 4,
          hint: "بلوغ المستوى 4"
        },
        {
          id: "rank-3",
          label: "محترف تعليلة",
          icon: "flame",
          source: "rank",
          isEarned: true,
          unlocked: level >= 3,
          hint: "بلوغ المستوى 3"
        },
        {
          id: "rank-2",
          label: "متسابق نشيط",
          icon: "zap",
          source: "rank",
          isEarned: true,
          unlocked: level >= 2,
          hint: "بلوغ المستوى 2"
        },
        {
          id: "daily-streak-7",
          label: "بطل السلسلة",
          icon: "medal",
          source: "earned",
          isEarned: true,
          unlocked: maxStreak >= 7,
          hint: "سلسلة 7 أيام في التحدي اليومي"
        },
        {
          id: "daily-streak-3",
          label: "مثابر اليومي",
          icon: "calendar",
          source: "earned",
          isEarned: true,
          unlocked: maxStreak >= 3,
          hint: "سلسلة 3 أيام في التحدي اليومي"
        },
        {
          id: "badge-round-champion",
          label: "بطل الجولة",
          icon: "trophy",
          source: "earned",
          isEarned: true,
          unlocked: Boolean(badgeUnlockedById.get("round-champion")),
          hint: "تحقيق أول فوز"
        },
        {
          id: "badge-challenge-addict",
          label: "مدمن تحديات",
          icon: "flame",
          source: "earned",
          isEarned: true,
          unlocked: Boolean(badgeUnlockedById.get("challenge-addict")),
          hint: "إكمال 10 جولات"
        },
        {
          id: "badge-content-creator",
          label: "صانع محتوى",
          icon: "sparkles",
          source: "earned",
          isEarned: true,
          unlocked: Boolean(badgeUnlockedById.get("content-creator")),
          hint: "قبول ونشر أول فئة مقترحة"
        },
        {
          id: "badge-feud-expert",
          label: "خبير تحدي الجمهور",
          icon: "mic",
          source: "earned",
          isEarned: true,
          unlocked: Boolean(badgeUnlockedById.get("feud-expert")),
          hint: "لعب 5 جولات في تحدي الجمهور"
        },
        {
          id: "badge-multi-talented",
          label: "متعدد المواهب",
          icon: "star",
          source: "earned",
          isEarned: true,
          unlocked: Boolean(badgeUnlockedById.get("multi-talented")),
          hint: "تجربة 3 ألعاب مختلفة"
        }
      ];

      const unlockedEarned = earnedCandidates.filter((t) => t.unlocked);
      const lockedEarned = earnedCandidates.filter((t) => !t.unlocked);
      const presets = TITLE_PRESETS_META.map((t) => ({
        ...t,
        isEarned: false,
        unlocked: true,
        hint: ""
      }));

      const seen = new Set();
      const unlocked = [];
      [...unlockedEarned, ...presets].forEach((item) => {
        const key = normalizeArabicKey(item.label);
        if (!key || seen.has(key)) return;
        seen.add(key);
        unlocked.push(item);
      });

      return {
        unlocked,
        earnedUnlocked: unlockedEarned,
        locked: lockedEarned,
        presets
      };
    }

    /**
     * حساب إحصائيات اللاعب الموحّدة، مستواه، آخر 10 جولات، والأوسمة عبر جميع الألعاب
     */
    computePlayerStats() {
      const profileId =
        window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfile === "function"
          ? window.SeenJeemHistoryStore.getActiveProfile().id
          : "default";
      const archive = window.SeenJeemArchiveStore;
      const myKey = normalizeArabicKey(this._profile.displayName);

      // 1) مباريات الأرشيف العام (classic / blitz / charades / feud)
      const allArchiveMatches =
        archive && typeof archive.getForProfile === "function" ? archive.getForProfile(profileId, "all") : [];

      const classicMatches = allArchiveMatches.filter((m) => m.mode === "classic");
      const blitzMatches = allArchiveMatches.filter((m) => m.mode === "blitz");
      const feudMatches = allArchiveMatches.filter((m) => m.mode === "feud");
      const charadesMatches = allArchiveMatches.filter((m) => m.mode === "charades");

      const evalMatchList = (list) => {
        let wins = 0;
        let topScore = 0;
        let pointsSum = 0;
        list.forEach((m) => {
          const teams = Array.isArray(m.teams) ? m.teams : [];
          let bestInMatch = 0;
          teams.forEach((t) => {
            const sc = Math.max(0, Number(t.score) || 0);
            if (sc > bestInMatch) bestInMatch = sc;
          });
          if (bestInMatch > topScore) topScore = bestInMatch;

          const myTeam = myKey ? teams.find((t) => normalizeArabicKey(t.name) === myKey) : null;
          pointsSum += myTeam ? Math.max(0, Number(myTeam.score) || 0) : bestInMatch;

          if (!m.isDraw && Array.isArray(m.winnerNames) && m.winnerNames.length > 0) {
            if (myKey && m.winnerNames.some((w) => normalizeArabicKey(w) === myKey)) {
              wins += 1;
            } else if (!myTeam && teams.length === 1 && bestInMatch > 0) {
              wins += 1;
            }
          }
        });
        return { matches: list.length, wins, topScore, pointsSum };
      };

      const sjClassic = evalMatchList(classicMatches);
      const blitzStats = evalMatchList(blitzMatches);
      const feudStats = evalMatchList(feudMatches);
      const charadesStats = evalMatchList(charadesMatches);

      // 2) إحصائيات برا السالفة
      const baraRoundsRaw =
        archive && typeof archive.getAllBaraSalfaRounds === "function"
          ? archive.getAllBaraSalfaRounds().filter((r) => (r.profileId || "default") === profileId)
          : [];
      const baraHof =
        archive && typeof archive.computeBaraSalfaHallOfFame === "function"
          ? archive.computeBaraSalfaHallOfFame(profileId)
          : { totalRounds: 0, leaderboard: [] };
      const myBaraRow = (baraHof.leaderboard || []).find((r) => r.key === myKey) || null;
      const baraRounds = myBaraRow ? myBaraRow.rounds : baraHof.totalRounds;
      const baraDetectRate = myBaraRow
        ? myBaraRow.detectionRate
        : baraHof.records && baraHof.records.topDetective
          ? baraHof.records.topDetective.rate
          : 0;
      const baraGuessRate = myBaraRow
        ? myBaraRow.guessRate
        : baraHof.records && baraHof.records.topInfiltrator
          ? baraHof.records.topInfiltrator.rate
          : 0;
      const baraCorrectVotes = myBaraRow ? myBaraRow.correctVotes : 0;
      const baraCorrectGuesses = myBaraRow ? myBaraRow.correctGuesses : 0;
      const baraWins = baraCorrectVotes + baraCorrectGuesses;
      const baraPoints = myBaraRow ? Math.max(0, Number(myBaraRow.totalPoints) || 0) : baraRounds * 100;

      // 3) إحصائيات المافيا
      const mafiaSessionsRaw =
        archive && typeof archive.getAllMafiaSessions === "function"
          ? archive.getAllMafiaSessions().filter((s) => (s.profileId || "default") === profileId)
          : [];
      const mafiaHof =
        archive && typeof archive.computeMafiaHallOfFame === "function"
          ? archive.computeMafiaHallOfFame(profileId)
          : { totalSessions: 0, summary: {}, leaderboard: [] };
      const myMafiaRow = (mafiaHof.leaderboard || []).find((r) => r.key === myKey) || null;
      const mafiaSessions = myMafiaRow ? myMafiaRow.sessions : mafiaHof.totalSessions;
      const mafiaWins = myMafiaRow ? myMafiaRow.totalWins : 0;
      const mafiaWinRate = myMafiaRow ? myMafiaRow.winRate : 0;

      // 4) إحصائيات تحدي الكل
      const qrSessionsRaw =
        archive && typeof archive.getAllQuizRaceSessions === "function"
          ? archive.getAllQuizRaceSessions().filter((s) => (s.profileId || "default") === profileId)
          : [];
      const qrHof =
        archive && typeof archive.computeQuizRaceHallOfFame === "function"
          ? archive.computeQuizRaceHallOfFame(profileId)
          : { totalRaces: 0, leaderboard: [] };
      const myQrRow = (qrHof.leaderboard || []).find((r) => r.key === myKey) || null;
      const qrRaces = myQrRow ? myQrRow.races : qrHof.totalRaces;
      const qrWins = myQrRow ? myQrRow.wins : 0;
      const qrTopScore = myQrRow
        ? myQrRow.bestScore
        : qrHof.records && qrHof.records.highestScore
          ? qrHof.records.highestScore.score
          : 0;
      const qrPoints = myQrRow ? Math.max(0, Number(myQrRow.totalScore) || 0) : 0;

      // 5) إحصائيات تحدي الصوت
      let audioClipsPlayed = 0;
      try {
        const rawAudioHist = localStorage.getItem("audio-challenge-history-v1");
        if (rawAudioHist) {
          const arr = JSON.parse(rawAudioHist);
          if (Array.isArray(arr)) audioClipsPlayed = arr.length;
        }
      } catch (_err) {}
      const audioRounds = audioClipsPlayed > 0 ? Math.ceil(audioClipsPlayed / 5) : 0;

      // 6) مساهمات اللاعب المعتمدة (لوسام «صانع محتوى»)
      const platform = window.AlMaidanPlatform;
      const mySubmissions = platform && typeof platform.getMySubmissions === "function" ? platform.getMySubmissions() : [];
      const approvedBySub = mySubmissions.filter((s) => s && s.status === "approved").length;
      const notifApproved =
        platform && typeof platform.getNotifications === "function"
          ? platform.getNotifications().filter((n) => n && n.type === "category_approved").length
          : 0;
      const approvedSubmissionsCount = Math.max(approvedBySub, notifApproved);

      // 7) المجاميع الكبرى + اللعبة الأكثر لعباً + عدد الألعاب المختلفة
      const gameCounts = [
        { id: "classic", name: "التحدي الثقافي", icon: "🎯", count: sjClassic.matches },
        { id: "feud", name: "تحدي الجمهور", icon: "👥", count: feudStats.matches },
        { id: "bara", name: "برا السالفة", icon: "🕵️", count: baraHof.totalRounds },
        { id: "blitz", name: "جولة البرق", icon: "⚡", count: blitzStats.matches },
        { id: "mafia", name: "المافيا", icon: "🕶️", count: mafiaHof.totalSessions },
        { id: "quiz_race", name: "تحدي الكل", icon: "🏁", count: qrHof.totalRaces },
        { id: "charades", name: "من غير كلام", icon: "🎭", count: charadesStats.matches },
        { id: "audio", name: "تحدي الصوت", icon: "🎵", count: audioRounds }
      ];

      const totalSessions = gameCounts.reduce((acc, g) => acc + g.count, 0);
      const distinctGamesPlayed = gameCounts.filter((g) => g.count > 0).length;
      const sortedMostPlayed = gameCounts.slice().sort((a, b) => b.count - a.count);
      const mostPlayedGame =
        sortedMostPlayed[0] && sortedMostPlayed[0].count > 0
          ? sortedMostPlayed[0]
          : { id: "", name: "لم تبدأ بعد", icon: "🎮", count: 0 };

      const totalWins =
        sjClassic.wins +
        blitzStats.wins +
        feudStats.wins +
        charadesStats.wins +
        baraWins +
        mafiaWins +
        qrWins;

      const totalPoints =
        sjClassic.pointsSum +
        blitzStats.pointsSum +
        feudStats.pointsSum +
        charadesStats.pointsSum +
        baraPoints +
        qrPoints +
        audioClipsPlayed * 50;

      const diamonds = platform && typeof platform.getUnlockedGames === "function" ? platform.getUnlockedGames() : 0;

      // حساب المستوى واللقب التلقائي (Rank & XP)
      const xp = totalSessions * 25 + totalWins * 40 + Math.floor(totalPoints / 200);
      const rank = computeRankFromXp(xp);

      // بناء قائمة آخر 10 جولات موحّدة عبر جميع الألعاب
      const recentFeed = [];

      allArchiveMatches.forEach((m) => {
        const modeMeta =
          m.mode === "feud"
            ? { id: "feud", name: "تحدي الجمهور", icon: "👥" }
            : m.mode === "blitz"
              ? { id: "blitz", name: "جولة البرق", icon: "⚡" }
              : m.mode === "charades"
                ? { id: "charades", name: "من غير كلام", icon: "🎭" }
                : { id: "classic", name: "التحدي الثقافي", icon: "🎯" };
        const teams = Array.isArray(m.teams) ? m.teams : [];
        const sortedTeams = teams.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
        const topTeam = sortedTeams[0];
        const scoreText =
          sortedTeams.length >= 2
            ? `${sortedTeams[0].score} - ${sortedTeams[1].score}`
            : `${topTeam ? topTeam.score : 0} نقطة`;

        let resultType = "done";
        let resultLabel = "مكتملة";
        if (m.isDraw) {
          resultType = "draw";
          resultLabel = "تعادل";
        } else if (myKey && Array.isArray(m.winnerNames) && m.winnerNames.some((w) => normalizeArabicKey(w) === myKey)) {
          resultType = "win";
          resultLabel = "فوز";
        } else if (myKey && teams.some((t) => normalizeArabicKey(t.name) === myKey)) {
          resultType = "loss";
          resultLabel = "خسارة";
        } else if (topTeam && topTeam.name) {
          resultType = "win";
          resultLabel = `فوز ${topTeam.name.slice(0, 14)}`;
        }

        recentFeed.push({
          id: m.matchId,
          gameId: modeMeta.id,
          gameName: modeMeta.name,
          gameIcon: modeMeta.icon,
          playedAt: Number(m.playedAt) || 0,
          scoreText,
          subtitle: sortedTeams.map((t) => t.name).slice(0, 2).join(" × "),
          resultType,
          resultLabel
        });
      });

      baraRoundsRaw.forEach((r) => {
        const players = Array.isArray(r.players) ? r.players : [];
        const me = myKey ? players.find((p) => normalizeArabicKey(p.name) === myKey) : null;
        let resultType = "done";
        let resultLabel = "مكتملة";
        let scoreText = `${players.length} لاعبين`;
        if (me) {
          scoreText = `${me.points || 0} نقطة`;
          if (me.correctVote || me.correctGuess) {
            resultType = "win";
            resultLabel = "فوز";
          } else {
            resultType = "loss";
            resultLabel = "خسارة";
          }
        }
        recentFeed.push({
          id: r.roundId,
          gameId: "bara",
          gameName: "برا السالفة",
          gameIcon: "🕵️",
          playedAt: Number(r.playedAt) || 0,
          scoreText,
          subtitle: r.categoryName || "جولة جماعية",
          resultType,
          resultLabel
        });
      });

      mafiaSessionsRaw.forEach((s) => {
        const players = Array.isArray(s.players) ? s.players : [];
        const me = myKey ? players.find((p) => normalizeArabicKey(p.name) === myKey) : null;
        let resultType = "done";
        let resultLabel =
          s.winnerFaction === "mafia"
            ? "فوز المافيا"
            : s.winnerFaction === "jester"
              ? "فوز المهرج"
              : s.winnerFaction === "serial_killer"
                ? "فوز القاتل المتسلسل"
                : "فوز المواطنين";
        if (me) {
          resultType = me.won ? "win" : "loss";
          resultLabel = me.won ? "فوز" : "خسارة";
        }
        recentFeed.push({
          id: s.sessionId,
          gameId: "mafia",
          gameName: "المافيا",
          gameIcon: "🕶️",
          playedAt: Number(s.playedAt) || 0,
          scoreText: `${players.length} لاعبين`,
          subtitle:
            s.winnerFaction === "mafia"
              ? "انتصار المافيا"
              : s.winnerFaction === "jester"
                ? "انتصار المهرج"
                : s.winnerFaction === "serial_killer"
                  ? "انتصار القاتل المتسلسل"
                  : "انتصار المواطنين",
          resultType,
          resultLabel
        });
      });

      qrSessionsRaw.forEach((s) => {
        const players = Array.isArray(s.players) ? s.players : [];
        const me = myKey ? players.find((p) => normalizeArabicKey(p.name) === myKey) : null;
        const top = players.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0];
        let resultType = "done";
        let resultLabel = "مكتملة";
        let scoreText = top ? `${top.score} نقطة` : `${players.length} لاعبين`;
        if (me) {
          scoreText = `${me.score || 0} نقطة`;
          resultType = me.won ? "win" : "loss";
          resultLabel = me.won ? "فوز" : "خسارة";
        }
        recentFeed.push({
          id: s.raceId,
          gameId: "quiz_race",
          gameName: "تحدي الكل",
          gameIcon: "🏁",
          playedAt: Number(s.playedAt) || 0,
          scoreText,
          subtitle: `${players.length} متسابقين`,
          resultType,
          resultLabel
        });
      });

      const recentRounds = recentFeed
        .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
        .slice(0, 10);

      // الأوسمة التحفيزية الـ 6 المطلوبة (تُفتح تلقائياً) — بصيغة «من» لتفادي انقلاب الكسور في RTL
      const badges = [
        {
          id: "first-step",
          icon: "🎯",
          name: "أول خطوة",
          desc: "لعب أول جولة في منصة تعليلة",
          unlocked: totalSessions >= 1,
          progressText: `${Math.min(1, totalSessions)} من 1`
        },
        {
          id: "round-champion",
          icon: "🏆",
          name: "بطل الجولة",
          desc: "تحقيق أول فوز في أي لعبة",
          unlocked: totalWins >= 1,
          progressText: `${Math.min(1, totalWins)} من 1`
        },
        {
          id: "challenge-addict",
          icon: "🔥",
          name: "مدمن تحديات",
          desc: "إكمال 10 جولات عبر ألعاب تعليلة",
          unlocked: totalSessions >= 10,
          progressText: `${Math.min(10, totalSessions)} من 10`
        },
        {
          id: "content-creator",
          icon: "✨",
          name: "صانع محتوى",
          desc: "قبول ونشر أول فئة مقترحة للجميع",
          unlocked: approvedSubmissionsCount >= 1,
          progressText: `${Math.min(1, approvedSubmissionsCount)} من 1`
        },
        {
          id: "feud-expert",
          icon: "👥",
          name: "خبير تحدي الجمهور",
          desc: "لعب 5 جولات في تحدي الجمهور",
          unlocked: feudStats.matches >= 5,
          progressText: `${Math.min(5, feudStats.matches)} من 5`
        },
        {
          id: "multi-talented",
          icon: "🌟",
          name: "متعدد المواهب",
          desc: "تجربة 3 ألعاب مختلفة على الأقل",
          unlocked: distinctGamesPlayed >= 3,
          progressText: `${Math.min(3, distinctGamesPlayed)} من 3`
        }
      ];

      return {
        totalSessions,
        totalWins,
        totalPoints,
        diamonds,
        mostPlayedGame,
        distinctGamesPlayed,
        approvedSubmissionsCount,
        level: rank.level,
        levelTitle: rank.levelTitle,
        levelIcon: rank.levelIcon,
        nextRankTitle: rank.nextRankTitle,
        xp: rank.xp,
        nextRankXp: rank.nextRankXp,
        remainingXp: rank.remainingXp,
        progressPct: rank.progressPct,
        nextLevelRemaining: rank.remainingXp,
        games: {
          seenJeem: { matches: sjClassic.matches, wins: sjClassic.wins, topScore: sjClassic.topScore },
          feud: { matches: feudStats.matches, wins: feudStats.wins, topScore: feudStats.topScore },
          baraSalfa: { rounds: baraRounds, detectRate: baraDetectRate, guessRate: baraGuessRate, wins: baraWins },
          blitz: { matches: blitzStats.matches, wins: blitzStats.wins, topScore: blitzStats.topScore },
          mafia: { sessions: mafiaSessions, wins: mafiaWins, winRate: mafiaWinRate },
          quizRace: { races: qrRaces, wins: qrWins, topScore: qrTopScore },
          charades: { matches: charadesStats.matches, wins: charadesStats.wins },
          audioChallenge: { clipsPlayed: audioClipsPlayed, rounds: audioRounds }
        },
        recentRounds,
        badges
      };
    }
  }

  window.SeenJeemProfile = new PlayerProfileManager();
  window.SeenJeemProfileUtils = {
    PROFILE_STORAGE_KEY,
    HAPTICS_STORAGE_KEY,
    AVATAR_PRESETS,
    COLOR_PRESETS,
    TITLE_PRESETS,
    TITLE_PRESETS_META,
    EARNED_TITLE_META_MAP,
    RANK_TIERS,
    sanitizePlayerTitle,
    getTitleMeta,
    createDefaultProfile,
    sanitizeProfile,
    computeRankFromXp
  };
})();
