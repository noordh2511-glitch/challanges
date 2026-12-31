/**
 * محرك الصوت المخصص لشاشة التلفزيون فقط (TV-Only Audio Engine — منصة تعليلة)
 * --------------------------------------------------------------------------
 * - يُحمّل فقط ضمن حزمة companion:tv (?mode=tv) ولا يُحمّل أبداً على هواتف اللاعبين
 *   لمنع تداخل الصوت والصدى في الغرفة.
 * - يعتمد 100% على Web Audio API (صفر ملفات خارجية، استجابة فورية بدون تأخير تحميل).
 * - يحترم حالة meta.tvMuted من Firebase لحظياً، ويتعامل بأناقة مع سياسة المتصفحات (Autoplay Policy).
 */
(function () {
  "use strict";

  const NARRATOR_AUDIO_BASE = "/assets/audio/mafia-narrator";
  const NARRATOR_PREFS_KEY = "taaleelah_mafia_narrator_prefs_v1";
  const TV_SPEAK_ENDPOINT = "https://europe-west1-seen-jeem-ad984.cloudfunctions.net/speakTvQuestion";
  const TV_SPEAK_MIN_TEXT_LENGTH = 2;
  const TV_SPEAK_MAX_TEXT_LENGTH = 350;
  const TV_SPEAK_CACHE_MAX_ENTRIES = 60;
  const TV_SPEAK_TIMEOUT_MS = 16000;
  const VALID_PERSONAS = new Set(["dramatic", "witty", "turbo"]);
  const VALID_RATES = [0.85, 1.0, 1.2];

  function sanitizeTvAnnouncementText(rawText) {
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
      .slice(0, TV_SPEAK_MAX_TEXT_LENGTH)
      .trim();
  }

  function base64ToMp3PlaybackUrl(base64Str, mimeType = "audio/mpeg") {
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

  const ARABIZI_DIGIT_MAP = Object.freeze({
    "3": "ع",
    "7": "ح",
    "5": "خ",
    "2": "أ",
    "9": "ص",
    "6": "ط",
    "8": "غ"
  });

  function isReducedMotionPreferred() {
    try {
      return (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch (_e) {
      return false;
    }
  }

  function sanitizeRate(rawRate) {
    const n = Number(rawRate);
    if (!Number.isFinite(n)) return 1.0;
    let best = 1.0;
    let bestDiff = Infinity;
    for (let i = 0; i < VALID_RATES.length; i++) {
      const diff = Math.abs(VALID_RATES[i] - n);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = VALID_RATES[i];
      }
    }
    return best;
  }

  function sanitizePersona(rawPersona) {
    const clean = String(rawPersona || "").trim().toLowerCase();
    return VALID_PERSONAS.has(clean) ? clean : "dramatic";
  }

  /**
   * تطبيع وتنظيف اسم اللاعب قبل النطق عبر Web Speech API:
   * - يتحقق أولاً من خريطة النطق المخصص (customMap).
   * - يزيل الإيموجيز والرموز الزخرفية والأرقام الزائدة.
   * - يحوّل أرقام العربيزي المدمجة في الأسماء اللاتينية (3→ع، 7→ح، 5→خ، 2→أ، 9→ص، 6→ط، 8→غ).
   */
  function normalizeNameForSpeech(rawName, customMap) {
    const original = String(rawName || "").trim();
    if (!original) return "اللاعب";

    if (customMap && typeof customMap === "object") {
      const lowerKey = original.toLowerCase();
      const customVal =
        customMap[original] ||
        customMap[lowerKey] ||
        (() => {
          const keys = Object.keys(customMap);
          for (let i = 0; i < keys.length; i++) {
            if (String(keys[i] || "").trim().toLowerCase() === lowerKey) {
              return customMap[keys[i]];
            }
          }
          return "";
        })();
      if (typeof customVal === "string" && customVal.trim()) {
        return customVal.trim().replace(/\s+/g, " ");
      }
    }

    // 1) إزالة الإيموجيز والرموز المصوّرة ومحددات الاختلاف ورموز الربط والكشيدة
    let cleaned = original
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\u0640]/g, "")
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, " ")
      .replace(/[\u2600-\u27BF\u2300-\u23FF\u2B00-\u2BFF]/g, " ");

    // 2) تحويل الفواصل والرموز الزخرفية إلى مسافات
    cleaned = cleaned.replace(/[_\-.,;:!?/\\|()[\]{}<>@#$%^&*+=~`"«»""''،؛؟★☆♡♥✦✧•·…]+/g, " ");

    // 3) معالجة كل كلمة على حدة (تحويل العربيزي في الكلمات اللاتينية وإزالة الأرقام الزائدة)
    const tokens = cleaned
      .split(/\s+/)
      .map((tok) => {
        if (!tok) return "";
        // تجاهل الكلمات المكوّنة من أرقام فقط (مثل 2025 أو 99)
        if (/^[0-9\u0660-\u0669\u06F0-\u06F9]+$/.test(tok)) return "";

        const hasLatin = /[a-zA-Z]/.test(tok);
        const hasArabic = /[\u0600-\u06FF]/.test(tok);

        if (hasLatin) {
          // إزالة لاحقة أرقام زائدة في نهاية الاسم (رقمان فأكثر مثل ahmed99 أو 3bood2025)
          let t = tok.replace(/[0-9]{2,}$/, "");
          // تحويل أرقام العربيزي المدمجة في الكلمات اللاتينية
          t = t.replace(/[2356789]/g, (d) => ARABIZI_DIGIT_MAP[d] || "");
          // إزالة أي أرقام متبقية غير مستخدمة في العربيزي (0, 1, 4)
          t = t.replace(/[0-9\u0660-\u0669\u06F0-\u06F9]+/g, "");
          return t.trim();
        }

        if (hasArabic) {
          return tok.replace(/[0-9\u0660-\u0669\u06F0-\u06F9]+/g, "").trim();
        }

        return tok.replace(/[^\u0600-\u06FFa-zA-Z]/g, "").trim();
      })
      .filter(Boolean);

    const joined = tokens.join(" ").replace(/\s+/g, " ").trim();
    return joined || "اللاعب";
  }

  const NARRATOR_MANIFEST = {
    test_voice: {
      file: `${NARRATOR_AUDIO_BASE}/test_voice.mp3`,
      durationMs: 7512,
      text: "صوت الراوي جاهز، استعدوا لسهرة المافيا في تعليلة."
    },
    night_intro: {
      file: `${NARRATOR_AUDIO_BASE}/night_intro.mp3`,
      durationMs: 6240,
      text: "حلّ الليل على المدينة... الجميع يغلق عينيه الآن."
    },
    mafia_wake_r1: {
      file: `${NARRATOR_AUDIO_BASE}/mafia_wake_r1.mp3`,
      durationMs: 7800,
      text: "المافيا يصحون الآن للتعارف فقط... لا اغتيال في الليلة الأولى."
    },
    mafia_done_r1: {
      file: `${NARRATOR_AUDIO_BASE}/mafia_done_r1.mp3`,
      durationMs: 4416,
      text: "تم التعارف... المافيا يرجعون للنوم."
    },
    mafia_wake: {
      file: `${NARRATOR_AUDIO_BASE}/mafia_wake.mp3`,
      durationMs: 6144,
      text: "المافيا يصحون الآن... اختاروا ضحيتكم بهدوء."
    },
    mafia_done: {
      file: `${NARRATOR_AUDIO_BASE}/mafia_done.mp3`,
      durationMs: 5352,
      text: "تم الاغتيال... المافيا يرجعون للنوم."
    },
    silencer_wake: {
      file: `${NARRATOR_AUDIO_BASE}/silencer_wake.mp3`,
      durationMs: 5496,
      text: "المُسكّت يصحو الآن... اختر من ستُسكِته في النهار."
    },
    silencer_done: {
      file: `${NARRATOR_AUDIO_BASE}/silencer_done.mp3`,
      durationMs: 5064,
      text: "تم التسكيت... المُسكّت يرجع للنوم."
    },
    doctor_wake: {
      file: `${NARRATOR_AUDIO_BASE}/doctor_wake.mp3`,
      durationMs: 5472,
      text: "الطبيب يصحو الآن... اختر من ستحميه هذه الليلة."
    },
    doctor_done: {
      file: `${NARRATOR_AUDIO_BASE}/doctor_done.mp3`,
      durationMs: 4776,
      text: "تمت الحماية... الطبيب يرجع للنوم."
    },
    detective_wake: {
      file: `${NARRATOR_AUDIO_BASE}/detective_wake.mp3`,
      durationMs: 6192,
      text: "المحقق يصحو الآن... اختر لاعباً للتحقق منه."
    },
    detective_done: {
      file: `${NARRATOR_AUDIO_BASE}/detective_done.mp3`,
      durationMs: 5568,
      text: "تم التحقق... المحقق يرجع للنوم."
    },
    night_awaiting_host: {
      file: `${NARRATOR_AUDIO_BASE}/night_awaiting_host.mp3`,
      durationMs: 6576,
      text: "انتهت جميع أدوار الليل... بانتظار المُقدّم لتأكيد بداية النهار."
    },
    morning_peaceful_r1: {
      file: `${NARRATOR_AUDIO_BASE}/morning_peaceful_r1.mp3`,
      durationMs: 10848,
      text: "أشرق الصباح واستيقظت المدينة! الليلة الأولى هادئة، لا إقصاء في الجولة الأولى، ابدؤوا النقاش."
    },
    morning_saved: {
      file: `${NARRATOR_AUDIO_BASE}/morning_saved.mp3`,
      durationMs: 9840,
      text: "أشرق الصباح واستيقظت المدينة! نجح الطبيب في إنقاذ الضحية، لم يُقصَ أحد هذه الليلة."
    },
    morning_eliminated: {
      file: `${NARRATOR_AUDIO_BASE}/morning_eliminated.mp3`,
      durationMs: 8232,
      text: "أشرق الصباح واستيقظت المدينة! للأسف، تم اغتيال أحد اللاعبين هذه الليلة."
    },
    day_defense: {
      file: `${NARRATOR_AUDIO_BASE}/day_defense.mp3`,
      durationMs: 6048,
      text: "انتهى التصويت... حانت لحظة الدفاع عن النفس."
    },
    revote_start: {
      file: `${NARRATOR_AUDIO_BASE}/revote_start.mp3`,
      durationMs: 5568,
      text: "تم طلب إعادة التصويت... صوّتوا الآن من جديد."
    }
  };

  class TaaleelahTvAudioEngine {
    constructor() {
      this._ctx = null;
      this._masterGain = null;
      this._muted = false;
      this._narratorMuted = false;
      this._speaking = false;
      this._speechUnlocked = false;
      this._htmlAudioUnlocked = false;
      this._lastSpokenKey = "";
      this._preferredArabicVoice = null;
      this._activeUtterance = null;
      this._utterancePool = [];
      this._speakDelayTimer = null;

      // موسيقى خلفية تحدي الجمهور (Lazy Load + Auto-Ducking — على التلفزيون فقط)
      this._feudBgmAudio = null;
      this._feudBgmMuted = false;
      this._feudBgmWantPlaying = false;
      this._feudBgmDefaultVol = 0.2;
      this._feudBgmDuckVol = 0.06;
      this._feudBgmDuckTimer = null;
      this._feudBgmRampRaf = null;
      this._feudBgmPagehideBound = false;
      try {
        this._feudBgmMuted = localStorage.getItem("feud-bgm-muted-v1") === "1";
      } catch (_e) {}
      this._speakWatchdog = null;

      // حزمة أصوات الراوي الاحترافية (MP3) بمشغّل HTMLAudioElement واحد مُعاد استخدامه + كاش Blob في الذاكرة
      // (يتفادى حد Chrome/SmartTV لعدد WebMediaPlayer ويضمن فك قفل Autoplay لجميع المقاطع الـ 18 بنقرة واحدة!)
      this._narratorManifest = Object.assign({}, NARRATOR_MANIFEST);
      this._narratorBlobUrls = new Map();
      this._narratorFetchPromises = new Map();
      this._narratorPlayer = null;
      this._narratorPreloaded = false;
      this._narratorQueue = [];
      this._narratorPlaying = false;
      this._currentNarratorAudio = null;
      this._currentNarratorItem = null;
      this._narratorCueWatchdog = null;
      this._narratorNextTimer = null;
      this._lastEnqueuedCueSig = "";
      this._narratorStats = {
        playedCount: 0,
        completedCount: 0,
        interruptedCount: 0,
        fallbackSpeechCount: 0,
        history: []
      };

      this._unlocked = false;
      this._listeners = new Set();
      this._volume = 0.82;
      this._gestureBound = false;

      // إعدادات الراوي الذكي (الشخصية + السرعة + الأجواء + الصوت العربي + النطق المخصص للأسماء)
      this._narratorPrefs = this._loadNarratorPrefs();
      this._announcementSeqId = 0;
      this._announcementTimers = [];
      this._lastAnnouncement = null;

      // الأجواء الصوتية التفاعلية عبر Web Audio API + خفض تلقائي عند الكلام (Audio Ducking)
      this._ambienceMode = "off";
      this._desiredAmbienceMode = "off";
      this._ambienceGain = null;
      this._ambienceNodes = [];
      this._ambienceBaseGain = 0;
      this._ambienceDucked = false;
      this._ambiencePagehideBound = false;

      // محرك المذيع الصوتي العربي السحابي (speakTvQuestion) — كاش في الذاكرة + خفض موسيقى الخلفية
      this._tvAnnouncerCache = new Map();
      this._tvAnnouncerAudio = null;
      this._tvAnnouncerAbortCtrl = null;
      this._tvAnnouncerTimeoutId = null;
      this._tvAnnouncerWatchdogId = null;
      this._tvAnnouncerSeq = 0;
      this._tvAnnouncerSpeaking = false;
      this._tvAnnouncerLoading = false;
      this._tvAnnouncerDucking = false;
      this._tvAnnouncerRateLimitedDate = "";
      this._tvAnnouncerRemaining = null;
      this._tvAnnouncerLastError = "";
      this._tvAnnouncerPagehideBound = false;

      this._bindAutoUnlockGesture();
      this._bindSpeechVoices();
    }

    _loadNarratorPrefs() {
      const defaults = {
        persona: "dramatic",
        rate: 1.0,
        ambienceEnabled: true,
        voiceURI: "",
        customNames: {}
      };
      try {
        if (typeof window === "undefined" || !window.localStorage) return defaults;
        const raw = window.localStorage.getItem(NARRATOR_PREFS_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return defaults;
        const cleanMap = {};
        if (parsed.customNames && typeof parsed.customNames === "object") {
          Object.keys(parsed.customNames).forEach((k) => {
            const key = String(k || "").trim();
            const val = String(parsed.customNames[k] || "").trim().slice(0, 40);
            if (key && val) cleanMap[key] = val;
          });
        }
        return {
          persona: sanitizePersona(parsed.persona),
          rate: sanitizeRate(parsed.rate),
          ambienceEnabled: parsed.ambienceEnabled !== false,
          voiceURI: typeof parsed.voiceURI === "string" ? parsed.voiceURI.trim() : "",
          customNames: cleanMap
        };
      } catch (_e) {
        return defaults;
      }
    }

    _saveNarratorPrefs() {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(NARRATOR_PREFS_KEY, JSON.stringify(this._narratorPrefs));
        }
      } catch (_e) {}
    }

    getNarratorPrefs() {
      return {
        persona: this._narratorPrefs.persona,
        rate: this._narratorPrefs.rate,
        ambienceEnabled: this._narratorPrefs.ambienceEnabled,
        voiceURI: this._narratorPrefs.voiceURI,
        customNames: Object.assign({}, this._narratorPrefs.customNames)
      };
    }

    setNarratorPrefs(patch = {}) {
      if (!patch || typeof patch !== "object") return this.getNarratorPrefs();
      if ("persona" in patch) {
        this._narratorPrefs.persona = sanitizePersona(patch.persona);
      }
      if ("rate" in patch) {
        this._narratorPrefs.rate = sanitizeRate(patch.rate);
      }
      if ("ambienceEnabled" in patch) {
        this._narratorPrefs.ambienceEnabled = Boolean(patch.ambienceEnabled);
        if (!this._narratorPrefs.ambienceEnabled) {
          this._stopAmbienceNodes(true);
        } else if (this._desiredAmbienceMode && this._desiredAmbienceMode !== "off" && !this._muted) {
          this.setAmbienceMode(this._desiredAmbienceMode);
        }
      }
      if ("voiceURI" in patch) {
        this._narratorPrefs.voiceURI = typeof patch.voiceURI === "string" ? patch.voiceURI.trim() : "";
        this._preferredArabicVoice = this._resolveActiveArabicVoice();
      }
      if ("customNames" in patch && patch.customNames && typeof patch.customNames === "object") {
        const cleanMap = {};
        Object.keys(patch.customNames).forEach((k) => {
          const key = String(k || "").trim();
          const val = String(patch.customNames[k] || "").trim().slice(0, 40);
          if (key && val) cleanMap[key] = val;
        });
        this._narratorPrefs.customNames = cleanMap;
      }
      this._saveNarratorPrefs();
      this._notify();
      return this.getNarratorPrefs();
    }

    getCustomNameMap() {
      return Object.assign({}, this._narratorPrefs.customNames);
    }

    setCustomPlayerName(rawName, spokenName) {
      const key = String(rawName || "").trim();
      if (!key) return this.getCustomNameMap();
      const val = String(spokenName || "").trim().slice(0, 40);
      const next = Object.assign({}, this._narratorPrefs.customNames);
      // إزالة أي مفتاح قديم مطابق بدون حساسية لحالة الأحرف
      Object.keys(next).forEach((k) => {
        if (k.toLowerCase() === key.toLowerCase()) delete next[k];
      });
      if (val) {
        next[key] = val;
      }
      this._narratorPrefs.customNames = next;
      this._saveNarratorPrefs();
      this._notify();
      return this.getCustomNameMap();
    }

    normalizeNameForSpeech(rawName, customMap) {
      return normalizeNameForSpeech(rawName, customMap !== undefined ? customMap : this._narratorPrefs.customNames);
    }

    getAvailableArabicVoices() {
      try {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        if (!Array.isArray(voices) || voices.length === 0) return [];
        const arVoices = voices.filter((v) => {
          const lang = String((v && v.lang) || "").toLowerCase();
          const name = String((v && v.name) || "").toLowerCase();
          return lang.startsWith("ar") || name.includes("arabic") || name.includes("عرب");
        });
        const scoreVoice = (v) => {
          const lang = String(v.lang || "").toLowerCase();
          const name = String(v.name || "").toLowerCase();
          let score = 10;
          if (lang.startsWith("ar-sa")) score += 50;
          else if (lang.startsWith("ar-jo")) score += 44;
          else if (lang.startsWith("ar-ae") || lang.startsWith("ar-kw") || lang.startsWith("ar-qa")) score += 38;
          else if (lang.startsWith("ar-eg")) score += 30;
          else if (lang.startsWith("ar")) score += 20;
          if (
            name.includes("natural") ||
            name.includes("neural") ||
            name.includes("google") ||
            name.includes("hamed") ||
            name.includes("zariyah") ||
            name.includes("majed") ||
            name.includes("maged")
          ) {
            score += 18;
          }
          if (v.localService) score += 5;
          return score;
        };
        return arVoices.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
      } catch (_e) {
        return [];
      }
    }

    _resolveActiveArabicVoice() {
      const voices = this.getAvailableArabicVoices();
      if (voices.length === 0) return null;
      const wantedUri = this._narratorPrefs && this._narratorPrefs.voiceURI;
      if (wantedUri) {
        const matched = voices.find((v) => v && (v.voiceURI === wantedUri || v.name === wantedUri));
        if (matched) return matched;
      }
      return voices[0] || null;
    }

    getNarratorManifest() {
      return this._narratorManifest;
    }

    getNarratorCueDurationMs(cueKey) {
      const entry = this._narratorManifest && this._narratorManifest[cueKey];
      return entry && Number(entry.durationMs) > 0 ? Number(entry.durationMs) : 6000;
    }

    getNarratorQueueStats() {
      return {
        playedCount: this._narratorStats.playedCount,
        completedCount: this._narratorStats.completedCount,
        interruptedCount: this._narratorStats.interruptedCount,
        fallbackSpeechCount: this._narratorStats.fallbackSpeechCount,
        queueLength: this._narratorQueue.length,
        playing: this._narratorPlaying,
        currentCueKey: this._currentNarratorItem ? this._currentNarratorItem.cueKey : null,
        history: this._narratorStats.history.slice(-30)
      };
    }

    /**
     * تحميل مسبق ذكي للـ 18 ملف MP3 إلى الذاكرة (Blob URLs) عند دخول لعبة المافيا على شاشة التلفزيون فقط
     * (لا يُحمّل أبداً في الصفحة الرئيسية، ويستخدم مشغّل Audio واحداً فقط لتفادي استهلاك WebMediaPlayer في Chrome/التلفزيون)
     */
    preloadMafiaNarratorAudio() {
      if (typeof window === "undefined" || typeof Audio === "undefined") return false;
      this._ensureNarratorPlayer();
      if (this._narratorPreloaded) return true;
      this._narratorPreloaded = true;

      if (typeof fetch === "function") {
        fetch(`${NARRATOR_AUDIO_BASE}/manifest.json`, { cache: "force-cache" })
          .then((r) => (r && r.ok ? r.json() : null))
          .then((data) => {
            if (data && typeof data === "object") {
              Object.keys(data).forEach((k) => {
                if (data[k] && data[k].file) {
                  this._narratorManifest[k] = data[k];
                }
              });
            }
          })
          .catch(() => {});

        const keys = Object.keys(this._narratorManifest);
        keys.forEach((cueKey) => {
          this._prefetchCueBlob(cueKey);
        });
      }
      return true;
    }

    _ensureNarratorPlayer() {
      if (typeof Audio === "undefined") return null;
      if (!this._narratorPlayer) {
        this._narratorPlayer = new Audio();
        this._narratorPlayer.preload = "auto";
      }
      return this._narratorPlayer;
    }

    _prefetchCueBlob(cueKey) {
      if (typeof fetch !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
        return Promise.resolve(null);
      }
      if (this._narratorBlobUrls.has(cueKey)) {
        return Promise.resolve(this._narratorBlobUrls.get(cueKey));
      }
      if (this._narratorFetchPromises.has(cueKey)) {
        return this._narratorFetchPromises.get(cueKey);
      }
      const entry = this._narratorManifest[cueKey];
      const url = (entry && entry.file) || `${NARRATOR_AUDIO_BASE}/${encodeURIComponent(cueKey)}.mp3`;
      const p = fetch(url)
        .then((res) => (res && res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob) return null;
          const objUrl = URL.createObjectURL(blob);
          this._narratorBlobUrls.set(cueKey, objUrl);
          return objUrl;
        })
        .catch(() => null);
      this._narratorFetchPromises.set(cueKey, p);
      return p;
    }

    _getCuePlaybackUrl(cueKey) {
      if (this._narratorBlobUrls.has(cueKey)) {
        return this._narratorBlobUrls.get(cueKey);
      }
      const entry = this._narratorManifest[cueKey];
      return (entry && entry.file) || `${NARRATOR_AUDIO_BASE}/${encodeURIComponent(cueKey)}.mp3`;
    }

    _bindSpeechVoices() {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const refresh = () => {
        const found = this._resolveActiveArabicVoice();
        if (found) this._preferredArabicVoice = found;
        this._notify();
      };
      refresh();
      // إعادة محاولة سريعة لـ getVoices() لأن Chrome/Edge تحمّل الأصوات بشكل غير متزامن
      setTimeout(refresh, 250);
      setTimeout(refresh, 1000);
      try {
        if (typeof window.speechSynthesis.addEventListener === "function") {
          window.speechSynthesis.addEventListener("voiceschanged", refresh);
        } else if ("onvoiceschanged" in window.speechSynthesis) {
          window.speechSynthesis.onvoiceschanged = refresh;
        }
      } catch (_e) {}
    }

    isSpeechSupported() {
      return (
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof window.SpeechSynthesisUtterance === "function"
      );
    }

    _findBestArabicVoice() {
      return this._resolveActiveArabicVoice();
    }

    _notify() {
      const state = this.getState();
      this._listeners.forEach((fn) => {
        try {
          fn(state);
        } catch (_e) {}
      });
    }

    onStateChange(fn) {
      if (typeof fn !== "function") return () => {};
      this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }

    getState() {
      return {
        unlocked: this._unlocked,
        speechUnlocked: this._speechUnlocked,
        speechSupported: this.isSpeechSupported(),
        muted: this._muted,
        narratorMuted: this._narratorMuted,
        speaking: this._speaking,
        ambienceMode: this._ambienceMode,
        ambienceEnabled: this._narratorPrefs.ambienceEnabled,
        persona: this._narratorPrefs.persona,
        rate: this._narratorPrefs.rate,
        voiceURI: this._narratorPrefs.voiceURI,
        hasLastAnnouncement: Boolean(this._lastAnnouncement),
        effectiveOn: this._unlocked && !this._muted,
        narratorEffectiveOn: !this._muted && !this._narratorMuted,
        tvAnnouncerSpeaking: this._tvAnnouncerSpeaking,
        tvAnnouncerLoading: this._tvAnnouncerLoading,
        tvAnnouncerRateLimited: this._isTvAnnouncerRateLimitedToday(),
        tvAnnouncerRemaining: this._tvAnnouncerRemaining
      };
    }

    isUnlocked() {
      return this._unlocked;
    }

    isMuted() {
      return this._muted;
    }

    isNarratorMuted() {
      return this._narratorMuted;
    }

    isSpeaking() {
      return this._speaking;
    }

    _ensureContext() {
      if (typeof window === "undefined") return null;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this._ctx) {
        this._ctx = new Ctx();
        this._masterGain = this._ctx.createGain();
        this._masterGain.gain.value = this._muted ? 0 : this._volume;
        this._masterGain.connect(this._ctx.destination);
      }
      return this._ctx;
    }

    _syncGain() {
      if (!this._ctx || !this._masterGain) return;
      try {
        const target = this._muted ? 0 : this._volume;
        this._masterGain.gain.setTargetAtTime(target, this._ctx.currentTime, 0.015);
      } catch (_e) {
        try {
          this._masterGain.gain.value = this._muted ? 0 : this._volume;
        } catch (_e2) {}
      }
    }

    _bindAutoUnlockGesture() {
      if (this._gestureBound || typeof window === "undefined") return;
      this._gestureBound = true;
      const handleGesture = () => {
        if (this._unlocked) return;
        this.unlock({ silent: true });
      };
      ["pointerdown", "click", "keydown"].forEach((ev) => {
        window.addEventListener(ev, handleGesture, { passive: true, capture: true });
      });
    }

    unlock({ silent = false } = {}) {
      try {
        const ctx = this._ensureContext();
        if (!ctx) return false;
        const markReady = () => {
          const wasUnlocked = this._unlocked;
          this._unlocked = ctx.state === "running";
          this._syncGain();
          if (this._unlocked && this._desiredAmbienceMode !== "off" && this._ambienceMode === "off" && this._narratorPrefs.ambienceEnabled && !this._muted) {
            this.setAmbienceMode(this._desiredAmbienceMode);
          }
          if (this._unlocked !== wasUnlocked) {
            this._notify();
          }
          if (this._unlocked && !silent && !this._muted) {
            this.playStudioReady();
          }
        };
        if (ctx.state === "suspended") {
          ctx
            .resume()
            .then(markReady)
            .catch(() => {});
        } else {
          markReady();
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    unlockAudio(opts = { silent: true }) {
      return this.unlock(opts);
    }

    setMuted(muted) {
      const next = Boolean(muted);
      if (this._muted === next) return;
      this._muted = next;
      if (this._muted) {
        this.stopNarrator();
        this.stopFeudAnnouncer();
        this.stopTvAnnouncement();
        this._stopAmbienceNodes(true);
        if (this._feudBgmAudio && !this._feudBgmAudio.paused) {
          try { this._feudBgmAudio.pause(); } catch (_e) {}
        }
      } else {
        if (this._feudBgmWantPlaying && !this._feudBgmMuted) {
          this.startFeudBgm();
        }
        if (this._desiredAmbienceMode && this._desiredAmbienceMode !== "off" && this._narratorPrefs.ambienceEnabled) {
          this.setAmbienceMode(this._desiredAmbienceMode);
        }
      }
      this._syncGain();
      this._notify();
    }

    setNarratorMuted(muted) {
      const next = Boolean(muted);
      if (this._narratorMuted === next) return;
      this._narratorMuted = next;
      if (this._narratorMuted) {
        this.stopNarrator();
      }
      this._notify();
    }

    _setSpeaking(active) {
      const next = Boolean(active);
      if (this._speaking === next) return;
      this._speaking = next;
      this._applyAmbienceDucking(next);
      this._notify();
    }

    _clearAnnouncementTimers() {
      this._announcementSeqId += 1;
      if (Array.isArray(this._announcementTimers)) {
        this._announcementTimers.forEach((id) => clearTimeout(id));
      }
      this._announcementTimers = [];
    }

    stopNarrator({ clearQueue = true, reason = "explicit" } = {}) {
      this._clearAnnouncementTimers();
      if (this._speakDelayTimer) {
        clearTimeout(this._speakDelayTimer);
        this._speakDelayTimer = null;
      }
      if (this._speakWatchdog) {
        clearTimeout(this._speakWatchdog);
        this._speakWatchdog = null;
      }
      if (this._narratorCueWatchdog) {
        clearTimeout(this._narratorCueWatchdog);
        this._narratorCueWatchdog = null;
      }
      if (this._narratorNextTimer) {
        clearTimeout(this._narratorNextTimer);
        this._narratorNextTimer = null;
      }
      if (clearQueue) {
        this._narratorQueue = [];
      }
      if (this._currentNarratorAudio) {
        const cur = this._currentNarratorAudio;
        const wasEnded = Boolean(cur.ended);
        cur.onended = null;
        cur.onerror = null;
        try {
          cur.pause();
          cur.currentTime = 0;
        } catch (_e) {}
        if (!wasEnded && reason === "interrupt") {
          this._narratorStats.interruptedCount += 1;
        }
        this._currentNarratorAudio = null;
      }
      this._currentNarratorItem = null;
      this._narratorPlaying = false;
      this._activeUtterance = null;
      try {
        if (this.isSpeechSupported() && typeof window.speechSynthesis.cancel === "function") {
          window.speechSynthesis.cancel();
        }
      } catch (_e) {}
      this._setSpeaking(false);
    }

    /**
     * فك قفل تشغيل ملفات الـ MP3 وWeb Audio داخل نقرة المستخدم مباشرة (User Gesture)
     * - يشغّل test_voice.mp3 مباشرة عند أول ضغط على «🔊 تفعيل صوت الاستوديو»
     */
    unlockSpeech({ playTestClip = true } = {}) {
      this._speechUnlocked = true;
      this._htmlAudioUnlocked = true;
      if (this._muted || this._narratorMuted) return false;
      if (!playTestClip) return true;
      return this.playNarratorCue("test_voice", this._narratorManifest.test_voice.text, {
        speechKey: `unlock:${Date.now()}`,
        force: true
      });
    }

    /** زر اختبار فوري للراوي على التلفزيون داخل نقرة المستخدم (يشغّل test_voice.mp3) */
    testNarrator() {
      this._muted = false;
      this._narratorMuted = false;
      this.unlock({ silent: true });
      this._speechUnlocked = true;
      this._htmlAudioUnlocked = true;
      this._syncGain();
      this._notify();
      // عند ضغط المستخدم الصريح على زر الاختبار نبدأ test_voice فوراً إذا لم يكن نفس المقطع قيد التشغيل
      if (this._currentNarratorItem && this._currentNarratorItem.cueKey === "test_voice" && this._narratorPlaying) {
        return true;
      }
      return this.playNarratorCue("test_voice", this._narratorManifest.test_voice.text, {
        speechKey: `test:${Date.now()}`,
        force: true
      });
    }

    /**
     * تشغيل مقطع راوي احترافي (MP3) ضمن طابور غير قاطع (Non-Interrupting Queue)
     * - ممنوع قطع المقطع الحالي في منتصفه عند وصول المقطع التالي؛ ينتظر انتهاءه عبر onended ثم يُشغّل التالي.
     * - الحد الأقصى لطول الطابور المنتظر = 2 مع تجاهل التكرار لنفس (cueKey + speechKey).
     * - في حالة فشل تحميل ملف MP3 فقط يتم الرجوع إلى speechSynthesis كـ Fallback احتياطي.
     */
    playNarratorCue(cueKey, fallbackText = "", { speechKey = "", force = false } = {}) {
      const cleanKey = String(cueKey || "").trim();
      const entry = cleanKey ? this._narratorManifest[cleanKey] : null;
      const text = String(fallbackText || (entry && entry.text) || "").trim();

      if (!cleanKey) {
        if (text) return this.speakNarrator(text, { speechKey, force });
        return false;
      }

      const sig = `${cleanKey}|${speechKey || cleanKey}`;
      if (!force && sig === this._lastEnqueuedCueSig) {
        return false;
      }
      this._lastEnqueuedCueSig = sig;

      if (this._muted || this._narratorMuted) {
        return false;
      }

      if (cleanKey !== "test_voice") {
        this._lastAnnouncement = {
          kind: "cue",
          cueKey: cleanKey,
          fallbackText: text,
          speechKey: speechKey || sig
        };
      }

      const item = {
        kind: "cue",
        cueKey: cleanKey,
        speechKey: speechKey || sig,
        sig,
        fallbackText: text,
        durationMs: this.getNarratorCueDurationMs(cleanKey)
      };

      // تجاهل التكرار إذا كان نفس المقطع يعمل حالياً أو موجوداً في الطابور
      if (this._narratorPlaying && this._currentNarratorItem && this._currentNarratorItem.sig === sig && !force) {
        return false;
      }
      if (this._narratorQueue.some((q) => q.sig === sig)) {
        return false;
      }

      if (this._narratorPlaying) {
        // ممنوع قطع المقطع الحالي: نضيفه للطابور (حد أقصى 2 عناصر منتظرة)
        if (this._narratorQueue.length >= 2) {
          this._narratorQueue[this._narratorQueue.length - 1] = item;
        } else {
          this._narratorQueue.push(item);
        }
        return true;
      }

      return this._startNarratorQueueItem(item);
    }

    _drainNarratorQueue() {
      if (this._muted || this._narratorMuted) {
        this._narratorQueue = [];
        this._setSpeaking(false);
        return;
      }
      if (this._narratorQueue.length === 0) {
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        this._setSpeaking(false);
        return;
      }
      const nextItem = this._narratorQueue.shift();
      if (!nextItem) {
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        this._setSpeaking(false);
        return;
      }
      // إبقاء _narratorPlaying = true خلال فاصل الـ 120ms لمنع أي تداخل مع مقطع جديد يصل في هذه اللحظة
      this._narratorPlaying = true;
      this._currentNarratorItem = nextItem;
      if (this._narratorNextTimer) {
        clearTimeout(this._narratorNextTimer);
        this._narratorNextTimer = null;
      }
      this._narratorNextTimer = setTimeout(() => {
        this._narratorNextTimer = null;
        if (this._muted || this._narratorMuted) {
          this._narratorQueue = [];
          this._narratorPlaying = false;
          this._currentNarratorItem = null;
          this._setSpeaking(false);
          return;
        }
        this._startNarratorQueueItem(nextItem);
      }, 120);
    }

    _startNarratorQueueItem(item) {
      if (!item || this._muted || this._narratorMuted) {
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        this._setSpeaking(false);
        return false;
      }

      if (item.kind === "announcement") {
        return this._startAnnouncementQueueItem(item);
      }

      if (this._narratorCueWatchdog) {
        clearTimeout(this._narratorCueWatchdog);
        this._narratorCueWatchdog = null;
      }

      const audio = this._ensureNarratorPlayer();
      if (!audio) {
        return this._fallbackToSpeechForItem(item);
      }

      const playbackUrl = this._getCuePlaybackUrl(item.cueKey);
      this._narratorPlaying = true;
      this._currentNarratorAudio = audio;
      this._currentNarratorItem = item;
      this._narratorStats.playedCount += 1;
      const startedAt = Date.now();
      let settled = false;

      const finishItem = ({ completed = true, usedFallback = false } = {}) => {
        if (settled) return;
        settled = true;
        if (this._narratorCueWatchdog) {
          clearTimeout(this._narratorCueWatchdog);
          this._narratorCueWatchdog = null;
        }
        audio.onended = null;
        audio.onerror = null;
        if (this._currentNarratorAudio === audio) {
          this._currentNarratorAudio = null;
        }
        this._currentNarratorItem = null;
        this._narratorPlaying = false;

        if (completed) {
          this._narratorStats.completedCount += 1;
        }
        this._narratorStats.history.push({
          cueKey: item.cueKey,
          completed,
          usedFallback,
          elapsedMs: Date.now() - startedAt
        });
        if (this._narratorStats.history.length > 40) {
          this._narratorStats.history.shift();
        }

        if (usedFallback) {
          this._fallbackToSpeechForItem(item);
          return;
        }
        this._drainNarratorQueue();
      };

      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.dataset.cueKey = item.cueKey;
        if (audio.src !== playbackUrl) {
          audio.src = playbackUrl;
        } else {
          audio.currentTime = 0;
        }
      } catch (_e) {}
      audio.muted = false;
      audio.volume = 1;

      audio.onended = () => finishItem({ completed: true });
      audio.onerror = () => finishItem({ completed: false, usedFallback: true });

      this._setSpeaking(true);

      const watchdogMs = Math.max(4000, (Number(item.durationMs) || 8000) + 4500);
      this._narratorCueWatchdog = setTimeout(() => {
        finishItem({ completed: true });
      }, watchdogMs);

      try {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => {
              this._htmlAudioUnlocked = true;
              if (!this._unlocked) {
                this._unlocked = true;
                this._notify();
              }
            })
            .catch((err) => {
              const name = String((err && err.name) || "");
              if (name === "NotAllowedError") {
                // المتصفح حظر التشغيل التلقائي قبل نقرة المستخدم — نُبقي زر تفعيل الصوت ظاهراً دون أخطاء
                finishItem({ completed: false, usedFallback: false });
              } else {
                finishItem({ completed: false, usedFallback: true });
              }
            });
        }
      } catch (_err) {
        finishItem({ completed: false, usedFallback: true });
      }
      return true;
    }

    _fallbackToSpeechForItem(item) {
      this._narratorStats.fallbackSpeechCount += 1;
      if (!item || !item.fallbackText) {
        this._drainNarratorQueue();
        return false;
      }
      this._narratorPlaying = true;
      this._currentNarratorItem = item;
      const done = () => {
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        this._drainNarratorQueue();
      };
      const started = this.speakNarrator(item.fallbackText, {
        speechKey: `${item.speechKey}:fb`,
        force: true,
        onComplete: done
      });
      if (!started) {
        setTimeout(done, 1500);
      }
      return started;
    }

    /**
     * استبدال أسماء اللاعبين الخام داخل نص الإعلان بنسختها المطبّعة أو النطق المخصص المحفوظ
     */
    _applyNameNormalizationToText(text, rawNames) {
      let out = String(text || "").trim();
      if (!out) return "";
      const list = Array.isArray(rawNames) ? rawNames : [];
      const seen = new Set();
      list.forEach((raw) => {
        const cleanRaw = String(raw || "").trim();
        if (!cleanRaw || seen.has(cleanRaw)) return;
        seen.add(cleanRaw);
        const spoken = this.normalizeNameForSpeech(cleanRaw);
        if (spoken && spoken !== cleanRaw) {
          out = out.split(cleanRaw).join(spoken);
        }
      });
      return out.replace(/\s+/g, " ").trim();
    }

    /**
     * تشغيل إعلان مافيا ديناميكي بأسماء اللاعبين عبر Web Speech API العربي مع:
     * - طابور غير قاطع ومنع تكرار عبر speechKey
     * - تطبيع أسماء اللاعبين وتطبيق النطق المخصص المحفوظ
     * - وقفة درامية (Suspense Beat) مع نبض قلب مولّد بـ Web Audio في الأحداث الحاسمة
     */
    playMafiaAnnouncement(payload, options = {}) {
      const opts = options && typeof options === "object" ? options : {};
      const normalizedPayload =
        typeof payload === "string"
          ? {
              eventType: "custom",
              playerNames: [],
              roleLabel: "",
              leadIn: "",
              nameSegment: "",
              revealSegment: "",
              fullText: payload.trim(),
              useSuspenseBeat: false
            }
          : payload && typeof payload === "object"
            ? payload
            : null;

      if (!normalizedPayload) return false;

      const rawNames = Array.isArray(normalizedPayload.playerNames) ? normalizedPayload.playerNames : [];
      const leadIn = this._applyNameNormalizationToText(normalizedPayload.leadIn || "", rawNames);
      const nameSegment = this._applyNameNormalizationToText(normalizedPayload.nameSegment || "", rawNames);
      const revealSegment = this._applyNameNormalizationToText(normalizedPayload.revealSegment || "", rawNames);
      const fullText =
        this._applyNameNormalizationToText(normalizedPayload.fullText || "", rawNames) ||
        [leadIn, nameSegment, revealSegment].filter(Boolean).join("... ").trim();

      if (!fullText) return false;

      const speechKey = String(opts.speechKey || normalizedPayload.speechKey || `${normalizedPayload.eventType || "ann"}:${fullText}`).trim();
      const force = Boolean(opts.force);
      const immediate = Boolean(opts.immediate);
      const sig = `ann|${speechKey}`;

      if (!force && sig === this._lastEnqueuedCueSig) {
        return false;
      }
      this._lastEnqueuedCueSig = sig;

      if (!opts.skipSaveLast) {
        this._lastAnnouncement = {
          kind: "announcement",
          payload: Object.assign({}, normalizedPayload),
          speechKey
        };
      }

      if (this._muted || this._narratorMuted) {
        return false;
      }

      const item = {
        kind: "announcement",
        cueKey: `ann:${normalizedPayload.eventType || "mafia"}`,
        speechKey,
        sig,
        payload: {
          eventType: normalizedPayload.eventType || "custom",
          persona: normalizedPayload.persona || this._narratorPrefs.persona,
          playerNames: rawNames.slice(),
          roleLabel: normalizedPayload.roleLabel || "",
          leadIn,
          nameSegment,
          revealSegment,
          fullText,
          useSuspenseBeat: Boolean(normalizedPayload.useSuspenseBeat)
        },
        immediate
      };

      if (immediate) {
        this.stopNarrator({ clearQueue: true, reason: "interrupt" });
        return this._startAnnouncementQueueItem(item);
      }

      if (this._narratorPlaying && this._currentNarratorItem && this._currentNarratorItem.sig === sig && !force) {
        return false;
      }
      if (this._narratorQueue.some((q) => q.sig === sig)) {
        return false;
      }

      if (this._narratorPlaying) {
        if (this._narratorQueue.length >= 2) {
          this._narratorQueue[this._narratorQueue.length - 1] = item;
        } else {
          this._narratorQueue.push(item);
        }
        return true;
      }

      return this._startAnnouncementQueueItem(item);
    }

    _startAnnouncementQueueItem(item) {
      if (!item || !item.payload || this._muted || this._narratorMuted) {
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        this._setSpeaking(false);
        return false;
      }

      this._clearAnnouncementTimers();
      const seqId = this._announcementSeqId;
      const p = item.payload;
      const persona = sanitizePersona(p.persona || this._narratorPrefs.persona);
      const reducedSuspense = persona === "turbo" || isReducedMotionPreferred();
      const hasSegmentedSuspense = Boolean(p.useSuspenseBeat && p.leadIn && p.nameSegment);

      this._narratorPlaying = true;
      this._currentNarratorItem = item;
      this._narratorStats.playedCount += 1;
      const startedAt = Date.now();
      this._setSpeaking(true);

      const finishAnnouncement = (completed = true) => {
        if (seqId !== this._announcementSeqId) return;
        this._narratorPlaying = false;
        this._currentNarratorItem = null;
        if (completed) this._narratorStats.completedCount += 1;
        this._narratorStats.history.push({
          cueKey: item.cueKey,
          completed,
          usedFallback: false,
          elapsedMs: Date.now() - startedAt
        });
        if (this._narratorStats.history.length > 40) this._narratorStats.history.shift();
        this._drainNarratorQueue();
      };

      const scheduleStep = (delayMs, fn) => {
        const tid = setTimeout(() => {
          const idx = this._announcementTimers.indexOf(tid);
          if (idx >= 0) this._announcementTimers.splice(idx, 1);
          if (seqId !== this._announcementSeqId || this._muted || this._narratorMuted) return;
          fn();
        }, Math.max(0, Number(delayMs) || 0));
        this._announcementTimers.push(tid);
      };

      const baseRate = this._getEffectiveSpeechRate(persona);
      const basePitch = this._getEffectiveSpeechPitch(persona);

      if (!hasSegmentedSuspense) {
        const started = this.speakNarrator(p.fullText, {
          speechKey: `${item.speechKey}:full`,
          force: true,
          immediate: Boolean(item.immediate),
          rate: baseRate,
          pitch: basePitch,
          keepSpeakingOnEnd: false,
          onComplete: () => finishAnnouncement(true)
        });
        if (!started && !this.isSpeechSupported()) {
          // في حالة عدم دعم Web Speech، speakNarrator ينادي onComplete عبر watchdog
          return true;
        }
        return started;
      }

      // التسلسل الدرامي: المقدمة ← وقفة تشويقية (1200ms + نبضة قلب أو 250ms في السريع/reduced-motion) ← اسم اللاعب ← وقفة قصيرة (450ms) ← الكشف/الخاتمة
      const suspenseMs = reducedSuspense ? 250 : 1200;
      const postNameMs = reducedSuspense ? 160 : 450;

      const speakRevealStep = () => {
        if (seqId !== this._announcementSeqId) return;
        if (!p.revealSegment) {
          finishAnnouncement(true);
          return;
        }
        this.speakNarrator(p.revealSegment, {
          speechKey: `${item.speechKey}:s3`,
          force: true,
          immediate: true,
          rate: baseRate,
          pitch: basePitch,
          keepSpeakingOnEnd: false,
          onComplete: () => finishAnnouncement(true)
        });
      };

      const speakNameStep = () => {
        if (seqId !== this._announcementSeqId) return;
        this.speakNarrator(p.nameSegment, {
          speechKey: `${item.speechKey}:s2`,
          force: true,
          immediate: true,
          rate: Math.max(0.76, baseRate * 0.94),
          pitch: Math.max(0.84, basePitch - 0.03),
          keepSpeakingOnEnd: Boolean(p.revealSegment),
          onComplete: () => {
            if (seqId !== this._announcementSeqId) return;
            if (!p.revealSegment) {
              finishAnnouncement(true);
              return;
            }
            scheduleStep(postNameMs, speakRevealStep);
          }
        });
      };

      this.speakNarrator(p.leadIn, {
        speechKey: `${item.speechKey}:s1`,
        force: true,
        immediate: Boolean(item.immediate),
        rate: baseRate,
        pitch: basePitch,
        keepSpeakingOnEnd: true,
        onComplete: () => {
          if (seqId !== this._announcementSeqId) return;
          if (!reducedSuspense) {
            this.playHeartbeatBeat({ count: 2, volume: 0.28 });
          }
          scheduleStep(suspenseMs, speakNameStep);
        }
      });

      return true;
    }

    _getEffectiveSpeechRate(persona) {
      const userRate = sanitizeRate(this._narratorPrefs && this._narratorPrefs.rate);
      const p = sanitizePersona(persona || (this._narratorPrefs && this._narratorPrefs.persona));
      let mult = 1.0;
      if (p === "dramatic") mult = 0.96;
      else if (p === "witty") mult = 1.04;
      else if (p === "turbo") mult = 1.14;
      return Math.max(0.75, Math.min(1.38, Number((userRate * mult).toFixed(2))));
    }

    _getEffectiveSpeechPitch(persona) {
      const p = sanitizePersona(persona || (this._narratorPrefs && this._narratorPrefs.persona));
      if (p === "dramatic") return 0.9;
      if (p === "witty") return 1.02;
      return 0.96;
    }

    /** إعادة نطق آخر إعلان أو مقطع راوي فوراً */
    replayLastNarrator(fallbackPayload = null, fallbackText = "") {
      this._muted = false;
      this._narratorMuted = false;
      this.unlock({ silent: true });
      this._speechUnlocked = true;
      this._htmlAudioUnlocked = true;
      this._syncGain();
      this._notify();

      const last = this._lastAnnouncement;
      if (last && last.kind === "announcement" && last.payload) {
        return this.playMafiaAnnouncement(last.payload, {
          speechKey: `replay:${Date.now()}`,
          force: true,
          immediate: true,
          skipSaveLast: true
        });
      }
      if (last && last.kind === "cue" && last.cueKey) {
        this.stopNarrator({ clearQueue: true, reason: "interrupt" });
        return this.playNarratorCue(last.cueKey, last.fallbackText || "", {
          speechKey: `replay:${Date.now()}`,
          force: true
        });
      }
      if (fallbackPayload && typeof fallbackPayload === "object") {
        return this.playMafiaAnnouncement(fallbackPayload, {
          speechKey: `replay:${Date.now()}`,
          force: true,
          immediate: true
        });
      }
      if (fallbackText && String(fallbackText).trim()) {
        return this.playMafiaAnnouncement(String(fallbackText).trim(), {
          speechKey: `replay:${Date.now()}`,
          force: true,
          immediate: true
        });
      }
      return this.testNarrator();
    }

    /** اختبار نطق أسماء اللاعبين المتصلين في اللوبي بجملة ترحيبية قصيرة */
    testPlayerNames(namesList = []) {
      this._muted = false;
      this._narratorMuted = false;
      this.unlock({ silent: true });
      this._speechUnlocked = true;
      this._htmlAudioUnlocked = true;
      this._syncGain();
      this._notify();

      const rawList = (Array.isArray(namesList) ? namesList : [])
        .map((item) => (typeof item === "string" ? item : item && item.name ? item.name : ""))
        .map((s) => String(s || "").trim())
        .filter(Boolean);

      if (rawList.length === 0) {
        return this.playMafiaAnnouncement(
          {
            eventType: "lobby_test",
            playerNames: [],
            fullText: "أهلاً بكم في سهرة المافيا من تعليلة، بانتظار انضمام اللاعبين للبدء.",
            useSuspenseBeat: false
          },
          { speechKey: `test_names:${Date.now()}`, force: true, immediate: true, skipSaveLast: true }
        );
      }

      const spokenNames = rawList.slice(0, 12).map((n) => this.normalizeNameForSpeech(n));
      const joinedNames =
        spokenNames.length === 1
          ? spokenNames[0]
          : `${spokenNames.slice(0, -1).join("، ")}، و${spokenNames[spokenNames.length - 1]}`;

      return this.playMafiaAnnouncement(
        {
          eventType: "lobby_test",
          playerNames: rawList,
          fullText: `أهلاً بكم في سهرة المافيا: ${joinedNames}. استعدوا لليلة مليئة بالتشويق!`,
          useSuspenseBeat: false
        },
        { speechKey: `test_names:${Date.now()}`, force: true, immediate: true, skipSaveLast: true }
      );
    }

    /** صوت نبضة قلب تشويقية خفيفة مولّدة 100% بـ Web Audio API */
    playHeartbeatBeat({ count = 2, volume = 0.28 } = {}) {
      if (!this._canPlay()) return false;
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;
      const beats = Math.max(1, Math.min(3, Number(count) || 1));
      const baseVol = Math.max(0.05, Math.min(0.42, Number(volume) || 0.28));

      for (let i = 0; i < beats; i++) {
        const offset = i * 0.56;
        // "Lub" — نبضة أولى أعمق
        this._tone({
          freq: 76,
          freqEnd: 38,
          duration: 0.14,
          type: "sine",
          vol: baseVol,
          delay: offset
        });
        // "Dub" — نبضة ثانية أخف بعد 165ms
        this._tone({
          freq: 62,
          freqEnd: 32,
          duration: 0.13,
          type: "triangle",
          vol: baseVol * 0.72,
          delay: offset + 0.165
        });
      }
      return true;
    }

    /* ==================== الأجواء الصوتية التفاعلية + Audio Ducking (100% Web Audio) ==================== */
    _bindAmbiencePagehide() {
      if (this._ambiencePagehideBound || typeof window === "undefined") return;
      this._ambiencePagehideBound = true;
      window.addEventListener("pagehide", () => {
        this.setAmbienceMode("off");
      });
    }

    _stopAmbienceNodes(immediate = false) {
      const ctx = this._ctx;
      const oldGain = this._ambienceGain;
      const oldNodes = this._ambienceNodes.slice();
      this._ambienceGain = null;
      this._ambienceNodes = [];
      this._ambienceMode = "off";
      this._ambienceBaseGain = 0;
      this._ambienceDucked = false;

      if (!oldGain && oldNodes.length === 0) return;

      const teardown = () => {
        oldNodes.forEach((n) => {
          try {
            if (typeof n.stop === "function") n.stop();
          } catch (_e) {}
          try {
            if (typeof n.disconnect === "function") n.disconnect();
          } catch (_e2) {}
        });
        if (oldGain) {
          try {
            oldGain.disconnect();
          } catch (_e3) {}
        }
      };

      if (immediate || !ctx || !oldGain) {
        teardown();
        return;
      }

      try {
        const now = ctx.currentTime;
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value || 0.0001), now);
        oldGain.gain.linearRampToValueAtTime(0.0001, now + 0.32);
        setTimeout(teardown, 360);
      } catch (_e) {
        teardown();
      }
    }

    _applyAmbienceDucking(isSpeaking) {
      this._ambienceDucked = Boolean(isSpeaking);
      const ctx = this._ctx;
      const gainNode = this._ambienceGain;
      if (!ctx || !gainNode || this._ambienceMode === "off" || this._ambienceBaseGain <= 0) return;
      try {
        const now = ctx.currentTime;
        const target = this._ambienceDucked ? this._ambienceBaseGain * 0.2 : this._ambienceBaseGain;
        const rampSec = this._ambienceDucked ? 0.18 : 0.48;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value || 0.0001), now);
        gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + rampSec);
      } catch (_e) {}
    }

    /**
     * ضبط الأجواء الصوتية التفاعلية للمافيا (100% Web Audio API — صفر ملفات خارجية):
     * - "night": أجواء ليل غامضة هادئة
     * - "day": هدوء صباحي دافئ
     * - "tension": نبض توتر خفيف للدفاع وآخر 10 ثوانٍ من التصويت
     * - "off": إيقاف سلس
     */
    setAmbienceMode(mode = "off") {
      const clean = String(mode || "off").trim().toLowerCase();
      const validMode = clean === "night" || clean === "day" || clean === "tension" ? clean : "off";
      this._desiredAmbienceMode = validMode;

      if (validMode === "off" || this._muted || !this._narratorPrefs.ambienceEnabled) {
        if (this._ambienceMode !== "off") {
          this._stopAmbienceNodes(this._muted);
          this._notify();
        }
        return false;
      }

      if (this._ambienceMode === validMode && this._ambienceGain) {
        return true;
      }

      this._bindAmbiencePagehide();
      if (!this._canPlay()) {
        // المتصفح لم يفك قفل Autoplay بعد — سنشغّله تلقائياً فور أول نقرة
        return false;
      }

      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;

      // إيقاف أي خلفية سابقة بسلاسة قبل بناء الخلفية الجديدة
      if (this._ambienceMode !== "off") {
        this._stopAmbienceNodes(false);
      }

      try {
        const now = ctx.currentTime;
        const bus = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";

        let baseGain = 0.06;
        const nodes = [filter];

        if (validMode === "night") {
          baseGain = 0.072;
          filter.frequency.setValueAtTime(240, now);
          filter.Q.setValueAtTime(1.1, now);

          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = "sine";
          osc2.type = "triangle";
          osc1.frequency.setValueAtTime(73.42, now); // D2
          osc2.frequency.setValueAtTime(110.0, now); // A2
          const g1 = ctx.createGain();
          const g2 = ctx.createGain();
          g1.gain.setValueAtTime(0.62, now);
          g2.gain.setValueAtTime(0.28, now);

          // تنفس بطيء للفلتر لإعطاء إحساس ليل سينمائي هادئ
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.type = "sine";
          lfo.frequency.setValueAtTime(0.14, now);
          lfoGain.gain.setValueAtTime(65, now);
          lfo.connect(lfoGain);
          lfoGain.connect(filter.frequency);

          osc1.connect(g1);
          g1.connect(filter);
          osc2.connect(g2);
          g2.connect(filter);
          osc1.start(now);
          osc2.start(now);
          lfo.start(now);
          nodes.push(osc1, osc2, lfo, g1, g2, lfoGain);
        } else if (validMode === "day") {
          baseGain = 0.048;
          filter.frequency.setValueAtTime(520, now);
          filter.Q.setValueAtTime(0.7, now);

          const freqs = [220.0, 277.18, 329.63]; // A major warm pad
          freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(f, now);
            g.gain.setValueAtTime(idx === 0 ? 0.44 : 0.24, now);
            osc.connect(g);
            g.connect(filter);
            osc.start(now);
            nodes.push(osc, g);
          });

          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.type = "sine";
          lfo.frequency.setValueAtTime(0.18, now);
          lfoGain.gain.setValueAtTime(90, now);
          lfo.connect(lfoGain);
          lfoGain.connect(filter.frequency);
          lfo.start(now);
          nodes.push(lfo, lfoGain);
        } else {
          // "tension" — نبض توتر خفيف للدفاع وآخر 10 ثوانٍ من التصويت
          baseGain = 0.082;
          filter.frequency.setValueAtTime(210, now);
          filter.Q.setValueAtTime(1.6, now);

          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = "sine";
          osc2.type = "triangle";
          osc1.frequency.setValueAtTime(55.0, now); // A1
          osc2.frequency.setValueAtTime(82.41, now); // E2

          const pulseGain = ctx.createGain();
          pulseGain.gain.setValueAtTime(0.55, now);

          const lfo = ctx.createOscillator();
          const lfoDepth = ctx.createGain();
          lfo.type = "sine";
          lfo.frequency.setValueAtTime(isReducedMotionPreferred() ? 0.35 : 1.35, now);
          lfoDepth.gain.setValueAtTime(0.32, now);
          lfo.connect(lfoDepth);
          lfoDepth.connect(pulseGain.gain);

          osc1.connect(pulseGain);
          osc2.connect(pulseGain);
          pulseGain.connect(filter);
          osc1.start(now);
          osc2.start(now);
          lfo.start(now);
          nodes.push(osc1, osc2, lfo, pulseGain, lfoDepth);
        }

        const initialTarget = this._speaking ? baseGain * 0.2 : baseGain;
        bus.gain.setValueAtTime(0.0001, now);
        bus.gain.linearRampToValueAtTime(Math.max(0.0001, initialTarget), now + 0.55);

        filter.connect(bus);
        bus.connect(this._masterGain);

        this._ambienceGain = bus;
        this._ambienceNodes = nodes;
        this._ambienceMode = validMode;
        this._ambienceBaseGain = baseGain;
        this._ambienceDucked = Boolean(this._speaking);
        this._notify();
        return true;
      } catch (_err) {
        this._stopAmbienceNodes(true);
        return false;
      }
    }

    /**
     * نطق جمل الراوي باللغة العربية على شاشة التلفزيون فقط (Web Speech API)
     * - يعالج خطأ Chrome الشهير عبر تأخير 80ms بعد cancel() قبل speak() (ما عدا عند نقرة المستخدم المباشرة immediate: true).
     * - يحتفظ بمرجع قوي للـ SpeechSynthesisUtterance لمنع حذفه بالـ Garbage Collector.
     * - لا يُلغي النطق أبداً إذا كانت قائمة getVoices() فارغة، بل يضبط lang = "ar-SA" ليستخدم المتصفح الصوت الافتراضي/السحابي.
     * - يفحص speechSynthesis.paused وينفذ resume() قبل النطق.
     */
    speakNarrator(
      text,
      {
        speechKey = "",
        force = false,
        immediate = false,
        rate = null,
        pitch = null,
        keepSpeakingOnEnd = false,
        onComplete = null
      } = {}
    ) {
      const clean = String(text || "").replace(/\s+/g, " ").trim();
      if (!clean) {
        if (typeof onComplete === "function") onComplete();
        return false;
      }

      const key = String(speechKey || clean);
      if (!force && key === this._lastSpokenKey) return false;
      this._lastSpokenKey = key;

      if (this._muted || this._narratorMuted) {
        this.stopNarrator();
        return false;
      }

      if (this._speakDelayTimer) {
        clearTimeout(this._speakDelayTimer);
        this._speakDelayTimer = null;
      }
      if (this._speakWatchdog) {
        clearTimeout(this._speakWatchdog);
        this._speakWatchdog = null;
      }

      if (!this.isSpeechSupported()) {
        this.playNarratorChime();
        this._setSpeaking(true);
        this._speakWatchdog = setTimeout(() => {
          this._speakWatchdog = null;
          this._setSpeaking(false);
          if (typeof onComplete === "function") onComplete();
        }, 2100);
        return false;
      }

      const synth = window.speechSynthesis;
      const hadActiveSpeech = Boolean(synth.speaking || synth.pending);

      const dispatchUtterance = () => {
        if (this._muted || this._narratorMuted) {
          this._setSpeaking(false);
          if (typeof onComplete === "function") onComplete();
          return false;
        }
        try {
          if (synth.paused && typeof synth.resume === "function") {
            synth.resume();
          }
        } catch (_e) {}

        const voice = this._resolveActiveArabicVoice() || this._preferredArabicVoice;
        if (voice) this._preferredArabicVoice = voice;

        try {
          const utt = new window.SpeechSynthesisUtterance(clean);
          utt.lang = (voice && voice.lang) || "ar-SA";
          if (voice) {
            utt.voice = voice;
          }
          utt.rate =
            Number.isFinite(Number(rate)) && Number(rate) > 0
              ? Number(rate)
              : this._getEffectiveSpeechRate();
          utt.pitch =
            Number.isFinite(Number(pitch)) && Number(pitch) > 0
              ? Number(pitch)
              : this._getEffectiveSpeechPitch();
          utt.volume = 1;

          // حفظ مرجع قوي لمنع Garbage Collector في Chrome من إسقاط الجملة قبل انتهائها
          this._activeUtterance = utt;
          this._utterancePool.push(utt);
          if (this._utterancePool.length > 6) {
            this._utterancePool.shift();
          }

          let released = false;
          const releaseUtterance = () => {
            if (released) return;
            released = true;
            if (this._speakWatchdog) {
              clearTimeout(this._speakWatchdog);
              this._speakWatchdog = null;
            }
            if (this._activeUtterance === utt) {
              this._activeUtterance = null;
              if (!keepSpeakingOnEnd) {
                this._setSpeaking(false);
              }
            }
            const idx = this._utterancePool.indexOf(utt);
            if (idx >= 0) this._utterancePool.splice(idx, 1);
            if (typeof onComplete === "function") onComplete();
          };

          this._setSpeaking(true);
          utt.onstart = () => {
            this._setSpeaking(true);
          };
          utt.onend = releaseUtterance;
          utt.onerror = releaseUtterance;

          synth.speak(utt);
          try {
            if (synth.paused && typeof synth.resume === "function") {
              synth.resume();
            }
          } catch (_e2) {}

          const maxMs = Math.min(14000, Math.max(3600, clean.length * 140));
          this._speakWatchdog = setTimeout(releaseUtterance, maxMs);
          return true;
        } catch (_err) {
          this.playNarratorChime();
          this._setSpeaking(false);
          if (typeof onComplete === "function") onComplete();
          return false;
        }
      };

      if (immediate) {
        try {
          if (hadActiveSpeech) synth.cancel();
        } catch (_e) {}
        return dispatchUtterance();
      }

      try {
        synth.cancel();
      } catch (_e) {}
      this._speakDelayTimer = setTimeout(() => {
        this._speakDelayTimer = null;
        dispatchUtterance();
      }, 80);
      return true;
    }

    /** نغمة راوي خفيفة وأنيقة كبديل عند الحاجة */
    playNarratorChime() {
      if (!this._canPlay()) return;
      this._tone({ freq: 329.63, freqEnd: 293.66, duration: 0.24, type: "sine", vol: 0.14, delay: 0 });
      this._tone({ freq: 440.0, freqEnd: 392.0, duration: 0.3, type: "triangle", vol: 0.11, delay: 0.1 });
    }

    _canPlay() {
      if (this._muted) return false;
      const ctx = this._ensureContext();
      if (!ctx) return false;
      if (ctx.state === "suspended") {
        ctx.resume().then(() => {
          if (ctx.state === "running" && !this._unlocked) {
            this._unlocked = true;
            this._notify();
          }
        }).catch(() => {});
        return false;
      }
      if (!this._unlocked && ctx.state === "running") {
        this._unlocked = true;
        this._notify();
      }
      return true;
    }

    _tone({ freq, freqEnd = null, duration = 0.2, type = "sine", vol = 0.22, delay = 0 }) {
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd && freqEnd > 0) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
      }
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.002, vol), now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(gain);
      gain.connect(this._masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    _createNoiseBuffer(durationSec = 0.5) {
      const ctx = this._ctx;
      if (!ctx) return null;
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(sampleRate * Math.max(0.02, Number(durationSec) || 0.2)));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    _applauseBurst(duration = 0.75, delay = 0.14) {
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return;
      try {
        const sampleRate = ctx.sampleRate || 44100;
        const length = Math.floor(sampleRate * duration);
        const buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        // تشكيل نبضات تصفيق ناعمة ومريحة عبر غلاف عشوائي متكرر
        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;
          const clapPulse = 0.55 + 0.45 * Math.sin(t * 58) * Math.sin(t * 23);
          const fade = Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) * Math.max(0, 1 - t / duration);
          data[i] = (Math.random() * 2 - 1) * clapPulse * fade * 0.35;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1450;
        filter.Q.value = 0.9;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.26, ctx.currentTime + delay);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this._masterGain);
        src.start(ctx.currentTime + delay);
      } catch (_err) {}
    }

    /* ==================== موسيقى خلفية تحدي الجمهور (BGM + Auto-Ducking) ==================== */
    _ensureFeudBgmAudio() {
      if (this._feudBgmAudio || typeof Audio === "undefined") return this._feudBgmAudio;
      const audio = new Audio("assets/audio/feud-bgm.mp3");
      audio.loop = true;
      audio.preload = "auto";
      audio.volume = this._feudBgmDefaultVol;
      this._feudBgmAudio = audio;
      if (!this._feudBgmPagehideBound && typeof window !== "undefined") {
        this._feudBgmPagehideBound = true;
        window.addEventListener("pagehide", () => this.stopFeudBgm());
      }
      return audio;
    }

    _rampFeudBgmVolume(targetVol, rampMs = 220) {
      const audio = this._feudBgmAudio;
      if (!audio) return;
      if (this._feudBgmRampRaf && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(this._feudBgmRampRaf);
        this._feudBgmRampRaf = null;
      }
      const clampedTarget = Math.max(0, Math.min(1, Number(targetVol) || 0));
      const startVol = Number.isFinite(audio.volume) ? audio.volume : this._feudBgmDefaultVol;
      if (rampMs <= 20 || typeof requestAnimationFrame !== "function" || Math.abs(startVol - clampedTarget) < 0.004) {
        try { audio.volume = clampedTarget; } catch (_e) {}
        return;
      }
      const startedAt = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - startedAt) / rampMs);
        const eased = 1 - Math.pow(1 - t, 2);
        try { audio.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * eased)); } catch (_e) {}
        if (t < 1 && this._feudBgmAudio === audio) {
          this._feudBgmRampRaf = requestAnimationFrame(step);
        } else {
          this._feudBgmRampRaf = null;
        }
      };
      this._feudBgmRampRaf = requestAnimationFrame(step);
    }

    isFeudBgmMuted() {
      return Boolean(this._feudBgmMuted);
    }

    setFeudBgmMuted(muted, save = true) {
      this._feudBgmMuted = Boolean(muted);
      if (save) {
        try { localStorage.setItem("feud-bgm-muted-v1", this._feudBgmMuted ? "1" : "0"); } catch (_e) {}
      }
      if (this._feudBgmMuted) {
        if (this._feudBgmAudio) {
          try { this._feudBgmAudio.pause(); } catch (_e) {}
        }
      } else if (this._feudBgmWantPlaying && !this._muted) {
        this.startFeudBgm();
      }
      this._notify();
      return this._feudBgmMuted;
    }

    toggleFeudBgmMute() {
      return this.setFeudBgmMuted(!this._feudBgmMuted, true);
    }

    startFeudBgm() {
      this._feudBgmWantPlaying = true;
      if (this._feudBgmMuted || this._muted) return false;
      const audio = this._ensureFeudBgmAudio();
      if (!audio) return false;
      try {
        audio.volume = this._feudBgmDuckTimer || this._tvAnnouncerDucking ? this._feudBgmDuckVol : this._feudBgmDefaultVol;
        if (audio.paused) {
          const p = audio.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
        return true;
      } catch (_e) {
        return false;
      }
    }

    stopFeudBgm() {
      this._feudBgmWantPlaying = false;
      if (this._feudBgmDuckTimer) {
        clearTimeout(this._feudBgmDuckTimer);
        this._feudBgmDuckTimer = null;
      }
      if (this._feudBgmRampRaf && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(this._feudBgmRampRaf);
        this._feudBgmRampRaf = null;
      }
      if (this._feudBgmAudio) {
        try {
          this._feudBgmAudio.pause();
          this._feudBgmAudio.currentTime = 0;
          this._feudBgmAudio.volume = this._feudBgmDefaultVol;
        } catch (_e) {}
      }
    }

    duckFeudBgm(durationMs = 1100) {
      if (!this._feudBgmAudio || this._feudBgmAudio.paused || this._feudBgmMuted || this._muted) return;
      this._rampFeudBgmVolume(this._feudBgmDuckVol, 120);
      if (this._feudBgmDuckTimer) {
        clearTimeout(this._feudBgmDuckTimer);
      }
      this._feudBgmDuckTimer = setTimeout(() => {
        this._feudBgmDuckTimer = null;
        if (this._feudBgmAudio && !this._feudBgmAudio.paused && !this._feudBgmMuted && !this._muted && !this._tvAnnouncerDucking) {
          this._rampFeudBgmVolume(this._feudBgmDefaultVol, 320);
        }
      }, Math.max(250, Number(durationMs) || 1100));
    }

    /* ==================== المذيع الصوتي العربي السحابي لشاشة TV (speakTvQuestion) ==================== */
    _isTvAnnouncerRateLimitedToday() {
      if (!this._tvAnnouncerRateLimitedDate) return false;
      try {
        return this._tvAnnouncerRateLimitedDate === new Date().toISOString().slice(0, 10);
      } catch (_e) {
        return false;
      }
    }

    isTvAnnouncerSpeaking() {
      return Boolean(this._tvAnnouncerSpeaking);
    }

    isTvAnnouncerLoading() {
      return Boolean(this._tvAnnouncerLoading);
    }

    getTvAnnouncerState() {
      return {
        speaking: Boolean(this._tvAnnouncerSpeaking),
        loading: Boolean(this._tvAnnouncerLoading),
        rateLimited: this._isTvAnnouncerRateLimitedToday(),
        remaining: this._tvAnnouncerRemaining,
        lastError: this._tvAnnouncerLastError,
        cacheSize: this._tvAnnouncerCache ? this._tvAnnouncerCache.size : 0
      };
    }

    _setTvAnnouncerDucking(active) {
      const next = Boolean(active);
      this._tvAnnouncerDucking = next;
      if (next) {
        if (this._feudBgmDuckTimer) {
          clearTimeout(this._feudBgmDuckTimer);
          this._feudBgmDuckTimer = null;
        }
        if (this._feudBgmAudio && !this._feudBgmAudio.paused && !this._feudBgmMuted && !this._muted) {
          this._rampFeudBgmVolume(this._feudBgmDuckVol, 150);
        }
        this._applyAmbienceDucking(true);
      } else {
        if (this._feudBgmAudio && !this._feudBgmAudio.paused && !this._feudBgmMuted && !this._muted && !this._feudBgmDuckTimer) {
          this._rampFeudBgmVolume(this._feudBgmDefaultVol, 380);
        }
        if (!this._speaking) {
          this._applyAmbienceDucking(false);
        }
      }
    }

    _cacheTvAnnouncerEntry(cacheKey, entry) {
      if (!this._tvAnnouncerCache || !cacheKey || !entry || !entry.url) return;
      if (this._tvAnnouncerCache.has(cacheKey)) {
        this._tvAnnouncerCache.delete(cacheKey);
      }
      while (this._tvAnnouncerCache.size >= TV_SPEAK_CACHE_MAX_ENTRIES) {
        const oldestKey = this._tvAnnouncerCache.keys().next().value;
        if (oldestKey === undefined) break;
        const evicted = this._tvAnnouncerCache.get(oldestKey);
        this._tvAnnouncerCache.delete(oldestKey);
        if (
          evicted &&
          evicted.isBlob &&
          evicted.url &&
          (!this._tvAnnouncerAudio || this._tvAnnouncerAudio.src !== evicted.url) &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          try {
            URL.revokeObjectURL(evicted.url);
          } catch (_e) {}
        }
      }
      this._tvAnnouncerCache.set(cacheKey, entry);
    }

    async _getTvAnnouncerIdToken() {
      const pickUser = (u) => (u && u.uid && typeof u.getIdToken === "function" ? u : null);
      const collectUsers = () => {
        if (typeof window === "undefined") return [];
        const cloud = window.SeenJeemCloudSync;
        const platform = window.AlMaidanPlatform;
        const roomSync = window.TaaleelahTvRoomSync;
        const tvSync = window.TaaleelahTvSync;
        const rtSync = window.SeenJeemRealtime;
        return [
          cloud && cloud._user,
          cloud && cloud._auth && cloud._auth.currentUser,
          platform && platform._auth && platform._auth.currentUser,
          roomSync && roomSync._auth && roomSync._auth.currentUser,
          tvSync && tvSync._auth && tvSync._auth.currentUser,
          rtSync && rtSync._auth && rtSync._auth.currentUser
        ]
          .map(pickUser)
          .filter(Boolean);
      };

      const users = collectUsers();
      let chosen = users.find((u) => !u.isAnonymous) || users[0] || null;

      if (!chosen && typeof window !== "undefined") {
        const tryEnsureAuth = async (svc, fnName) => {
          if (!svc || typeof svc[fnName] !== "function") return null;
          try {
            const res = await svc[fnName]({ requireAuth: false });
            if (res && res.auth && typeof res.auth.authStateReady === "function") {
              try {
                await res.auth.authStateReady();
              } catch (_e0) {}
            }
            return (
              pickUser(res && res.auth && res.auth.currentUser) ||
              pickUser(svc._auth && svc._auth.currentUser) ||
              pickUser(svc._user)
            );
          } catch (_e) {
            return null;
          }
        };

        chosen =
          (await tryEnsureAuth(window.TaaleelahTvRoomSync, "_ensureFirebase")) ||
          (await tryEnsureAuth(window.TaaleelahTvSync, "_ensureFirebase")) ||
          (await tryEnsureAuth(window.AlMaidanPlatform, "ensureReady")) ||
          (await tryEnsureAuth(window.SeenJeemCloudSync, "_ensureFirebase"));
      }

      if (!chosen) return "";
      try {
        const token = await chosen.getIdToken();
        return typeof token === "string" ? token.trim() : "";
      } catch (_err) {
        return "";
      }
    }

    /**
     * إيقاف أي قراءة جارية للمذيع الصوتي وإلغاء أي طلب شبكة معلّق فوراً مع إعادة مستوى موسيقى الخلفية بسلاسة.
     */
    stopTvAnnouncement() {
      this._tvAnnouncerSeq += 1;

      if (this._tvAnnouncerTimeoutId) {
        clearTimeout(this._tvAnnouncerTimeoutId);
        this._tvAnnouncerTimeoutId = null;
      }
      if (this._tvAnnouncerWatchdogId) {
        clearTimeout(this._tvAnnouncerWatchdogId);
        this._tvAnnouncerWatchdogId = null;
      }
      if (this._tvAnnouncerAbortCtrl) {
        try {
          this._tvAnnouncerAbortCtrl.abort();
        } catch (_e) {}
        this._tvAnnouncerAbortCtrl = null;
      }
      if (this._tvAnnouncerAudio) {
        const audio = this._tvAnnouncerAudio;
        audio.onended = null;
        audio.onerror = null;
        audio.onplay = null;
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch (_e) {}
      }

      const changed = Boolean(this._tvAnnouncerSpeaking || this._tvAnnouncerLoading);
      this._tvAnnouncerSpeaking = false;
      this._tvAnnouncerLoading = false;
      this._setTvAnnouncerDucking(false);
      if (changed) {
        this._notify();
      }
    }

    _playTvAnnouncerPlaybackUrl(playbackUrl, mySeq, meta = {}) {
      return new Promise((resolve) => {
        if (
          mySeq !== this._tvAnnouncerSeq ||
          !playbackUrl ||
          typeof Audio === "undefined" ||
          (this._muted && !meta.ignoreMute)
        ) {
          if (mySeq === this._tvAnnouncerSeq) {
            this._tvAnnouncerLoading = false;
            this._tvAnnouncerSpeaking = false;
            this._setTvAnnouncerDucking(false);
            this._notify();
          }
          resolve({ ok: false, reason: "aborted" });
          return;
        }

        if (!this._tvAnnouncerAudio) {
          this._tvAnnouncerAudio = new Audio();
          this._tvAnnouncerAudio.preload = "auto";
        }
        const audio = this._tvAnnouncerAudio;
        let finished = false;

        const finishPlayback = (reason = "ended") => {
          if (finished) return;
          finished = true;
          if (this._tvAnnouncerWatchdogId) {
            clearTimeout(this._tvAnnouncerWatchdogId);
            this._tvAnnouncerWatchdogId = null;
          }
          audio.onended = null;
          audio.onerror = null;
          audio.onplay = null;
          if (mySeq === this._tvAnnouncerSeq) {
            this._tvAnnouncerLoading = false;
            this._tvAnnouncerSpeaking = false;
            this._setTvAnnouncerDucking(false);
            this._notify();
          }
          if (typeof meta.onEnd === "function") {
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

        this._tvAnnouncerLoading = false;
        this._tvAnnouncerSpeaking = true;
        this._setTvAnnouncerDucking(true);
        this._notify();

        audio.onended = () => finishPlayback("ended");
        audio.onerror = () => finishPlayback("audio_error");

        this._tvAnnouncerWatchdogId = setTimeout(() => {
          finishPlayback("watchdog");
        }, 45000);

        try {
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise
              .then(() => {
                if (mySeq !== this._tvAnnouncerSeq) {
                  try {
                    audio.pause();
                    audio.currentTime = 0;
                  } catch (_e) {}
                  resolve({ ok: false, reason: "aborted" });
                  return;
                }
                this._htmlAudioUnlocked = true;
                if (typeof meta.onStart === "function") {
                  try {
                    meta.onStart();
                  } catch (_e) {}
                }
                resolve({
                  ok: true,
                  cached: Boolean(meta.cached),
                  remaining: this._tvAnnouncerRemaining
                });
              })
              .catch((err) => {
                const name = String((err && err.name) || "");
                finishPlayback(name === "NotAllowedError" ? "autoplay_blocked" : "play_error");
                resolve({
                  ok: false,
                  reason: name === "NotAllowedError" ? "autoplay_blocked" : "play_error"
                });
              });
          } else {
            if (typeof meta.onStart === "function") {
              try {
                meta.onStart();
              } catch (_e) {}
            }
            resolve({
              ok: true,
              cached: Boolean(meta.cached),
              remaining: this._tvAnnouncerRemaining
            });
          }
        } catch (_err) {
          finishPlayback("play_error");
          resolve({ ok: false, reason: "play_error" });
        }
      });
    }

    /**
     * قراءة سؤال شاشة التلفزيون بصوت المذيع العربي السحابي (Google Cloud TTS — speakTvQuestion):
     * - يحتفظ بكاش في الذاكرة (Map) طوال الجلسة لتجنب إعادة استدعاء السيرفر لنفس السؤال.
     * - يوقف أي قراءة جارية أو طلب شبكة سابق فوراً عبر AbortController + إيقاف Audio.
     * - يخفض موسيقى الخلفية تلقائياً (BGM ducking) طوال القراءة ويعيدها بسلاسة عند الانتهاء أو الإيقاف.
     * - يعالج الأخطاء بصمت لطيف بدون كسر اللعب (أوفلاين / 429 / عدم توفر auth / autoplay).
     */
    async speakTvQuestion(text, opts = {}) {
      const options = opts && typeof opts === "object" ? opts : {};
      const cleanText = sanitizeTvAnnouncementText(text);
      if (cleanText.length < TV_SPEAK_MIN_TEXT_LENGTH) {
        return { ok: false, reason: "invalid_text" };
      }

      if (this._muted && !options.ignoreMute) {
        return { ok: false, reason: "muted" };
      }

      if (!this._tvAnnouncerPagehideBound && typeof window !== "undefined") {
        this._tvAnnouncerPagehideBound = true;
        window.addEventListener("pagehide", () => this.stopTvAnnouncement());
      }

      // إيقاف أي قراءة أو طلب سابق فوراً قبل البدء
      this.stopTvAnnouncement();
      const mySeq = this._tvAnnouncerSeq;
      const voiceStyle = options.voiceStyle === "classic" ? "classic" : "studio";
      const cacheKey = `${voiceStyle}::${cleanText}`;

      // 1) التحقق من الكاش في الذاكرة أولاً (صفر استدعاء للسيرفر عند إعادة القراءة)
      const cached = this._tvAnnouncerCache.get(cacheKey);
      if (cached && cached.url) {
        return this._playTvAnnouncerPlaybackUrl(cached.url, mySeq, {
          cached: true,
          ignoreMute: Boolean(options.ignoreMute),
          onStart: options.onStart,
          onEnd: options.onEnd
        });
      }

      // 2) التحقق الصامت من حالة الشبكة والحد اليومي ودعم المتصفح
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        this._tvAnnouncerLastError = "offline";
        return { ok: false, reason: "offline" };
      }
      if (this._isTvAnnouncerRateLimitedToday() && !options.force) {
        this._tvAnnouncerLastError = "rate_limited";
        return { ok: false, reason: "rate_limited", status: 429, remaining: 0 };
      }
      if (typeof fetch !== "function" || typeof Audio === "undefined") {
        return { ok: false, reason: "unsupported" };
      }

      this._tvAnnouncerLoading = true;
      this._tvAnnouncerLastError = "";
      this._notify();

      try {
        const idToken = await this._getTvAnnouncerIdToken();
        if (mySeq !== this._tvAnnouncerSeq) {
          return { ok: false, reason: "aborted" };
        }
        if (!idToken) {
          this._tvAnnouncerLoading = false;
          this._tvAnnouncerLastError = "no_auth";
          this._notify();
          return { ok: false, reason: "no_auth" };
        }

        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        this._tvAnnouncerAbortCtrl = controller;
        if (controller) {
          this._tvAnnouncerTimeoutId = setTimeout(() => {
            try {
              controller.abort();
            } catch (_e) {}
          }, TV_SPEAK_TIMEOUT_MS);
        }

        const response = await fetch(TV_SPEAK_ENDPOINT, {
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

        if (this._tvAnnouncerTimeoutId) {
          clearTimeout(this._tvAnnouncerTimeoutId);
          this._tvAnnouncerTimeoutId = null;
        }
        if (this._tvAnnouncerAbortCtrl === controller) {
          this._tvAnnouncerAbortCtrl = null;
        }

        if (mySeq !== this._tvAnnouncerSeq) {
          return { ok: false, reason: "aborted" };
        }

        if (response.status === 429) {
          try {
            this._tvAnnouncerRateLimitedDate = new Date().toISOString().slice(0, 10);
          } catch (_e) {}
          this._tvAnnouncerRemaining = 0;
          this._tvAnnouncerLoading = false;
          this._tvAnnouncerLastError = "rate_limited";
          this._notify();
          return { ok: false, reason: "rate_limited", status: 429, remaining: 0 };
        }

        if (!response.ok) {
          this._tvAnnouncerLoading = false;
          this._tvAnnouncerLastError = `http_${response.status}`;
          this._notify();
          return { ok: false, reason: "http_error", status: response.status };
        }

        let data = null;
        try {
          data = await response.json();
        } catch (_parseErr) {
          data = null;
        }

        if (mySeq !== this._tvAnnouncerSeq) {
          return { ok: false, reason: "aborted" };
        }

        if (!data || !data.ok || typeof data.audioBase64 !== "string" || !data.audioBase64.trim()) {
          this._tvAnnouncerLoading = false;
          this._tvAnnouncerLastError = "invalid_payload";
          this._notify();
          return { ok: false, reason: "invalid_payload" };
        }

        if (typeof data.remaining === "number" && Number.isFinite(data.remaining)) {
          this._tvAnnouncerRemaining = data.remaining;
        }

        const playback = base64ToMp3PlaybackUrl(data.audioBase64, data.mimeType || "audio/mpeg");
        if (!playback.url) {
          this._tvAnnouncerLoading = false;
          this._tvAnnouncerLastError = "decode_failed";
          this._notify();
          return { ok: false, reason: "decode_failed" };
        }

        this._cacheTvAnnouncerEntry(cacheKey, {
          url: playback.url,
          isBlob: playback.isBlob,
          voiceUsed: data.voiceUsed || "",
          createdAt: Date.now()
        });

        return this._playTvAnnouncerPlaybackUrl(playback.url, mySeq, {
          cached: false,
          ignoreMute: Boolean(options.ignoreMute),
          onStart: options.onStart,
          onEnd: options.onEnd
        });
      } catch (err) {
        if (this._tvAnnouncerTimeoutId) {
          clearTimeout(this._tvAnnouncerTimeoutId);
          this._tvAnnouncerTimeoutId = null;
        }
        if (mySeq !== this._tvAnnouncerSeq || (err && err.name === "AbortError")) {
          if (mySeq === this._tvAnnouncerSeq) {
            this._tvAnnouncerLoading = false;
            this._notify();
          }
          return { ok: false, reason: "aborted" };
        }
        this._tvAnnouncerLoading = false;
        this._tvAnnouncerLastError = "network_error";
        this._notify();
        return { ok: false, reason: "network_error" };
      }
    }

    /* ==================== مذيع تحدي الجمهور العربي (TV Only) ==================== */
    _initFeudAnnouncerState() {
      if (this._feudAnnouncerInited) return;
      this._feudAnnouncerInited = true;
      this._feudAnnouncerAudio = null;
      this._feudAnnouncerCache = new Map();
      this._feudAnnouncerLastKey = "";
      this._feudAnnouncerLastTs = 0;
      this._feudAnnouncerPaths = {
        intro: "assets/audio/feud-announcer/intro.mp3",
        faceoff: "assets/audio/feud-announcer/faceoff.mp3",
        double: "assets/audio/feud-announcer/double.mp3",
        triple: "assets/audio/feud-announcer/triple.mp3",
        steal: "assets/audio/feud-announcer/steal.mp3",
        fast_money: "assets/audio/feud-announcer/fast_money.mp3"
      };
      if (typeof window !== "undefined") {
        window.addEventListener("pagehide", () => this.stopFeudAnnouncer());
      }
    }

    stopFeudAnnouncer() {
      this._initFeudAnnouncerState();
      if (!this._feudAnnouncerAudio) return;
      try {
        this._feudAnnouncerAudio.pause();
        this._feudAnnouncerAudio.currentTime = 0;
      } catch (_e) {}
    }

    playFeudAnnouncer(key) {
      this._initFeudAnnouncerState();
      const cleanKey = String(key || "").trim();
      const url = this._feudAnnouncerPaths[cleanKey];
      if (!url || this._muted || typeof Audio === "undefined") return false;

      const now = Date.now();
      if (cleanKey === this._feudAnnouncerLastKey && now - this._feudAnnouncerLastTs < 350) {
        return false;
      }
      this._feudAnnouncerLastKey = cleanKey;
      this._feudAnnouncerLastTs = now;

      let entry = this._feudAnnouncerCache.get(cleanKey);
      if (!entry) {
        entry = { url, blobUrl: "", fetching: false };
        this._feudAnnouncerCache.set(cleanKey, entry);
      }
      if (!entry.blobUrl && !entry.fetching && typeof fetch === "function" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        entry.fetching = true;
        fetch(url)
          .then((res) => (res && res.ok ? res.blob() : null))
          .then((blob) => {
            if (blob && blob.size > 0) {
              entry.blobUrl = URL.createObjectURL(blob);
            }
          })
          .catch(() => {})
          .finally(() => {
            entry.fetching = false;
          });
      }

      if (!this._feudAnnouncerAudio) {
        const audio = new Audio();
        audio.preload = "auto";
        this._feudAnnouncerAudio = audio;
      }

      const audio = this._feudAnnouncerAudio;
      const targetSrc = entry.blobUrl || entry.url;
      try {
        audio.pause();
        if (audio.getAttribute("data-announcer-src") !== targetSrc) {
          audio.src = targetSrc;
          audio.setAttribute("data-announcer-src", targetSrc);
        }
        audio.currentTime = 0;
        audio.volume = 0.95;
        this.duckFeudBgm(2600);
        const p = audio.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
        return true;
      } catch (_e) {
        return false;
      }
    }

    /* ==================== المؤثرات الصوتية ==================== */

    /** نغمة خفيفة عند تفعيل صوت الاستوديو */
    playStudioReady() {
      if (!this._canPlay()) return;
      this._tone({ freq: 523.25, duration: 0.11, type: "triangle", vol: 0.18, delay: 0 });
      this._tone({ freq: 783.99, duration: 0.18, type: "sine", vol: 0.2, delay: 0.08 });
    }

    /** صوت جرس حماسي عند فوز لاعب بالـ Buzzer */
    playBuzzer() {
      if (!this._canPlay()) return;
      this.duckFeudBgm(1100);
      this._tone({ freq: 587.33, freqEnd: 880, duration: 0.14, type: "sawtooth", vol: 0.22, delay: 0 });
      this._tone({ freq: 880, duration: 0.28, type: "triangle", vol: 0.28, delay: 0.06 });
      this._tone({ freq: 1174.66, duration: 0.34, type: "sine", vol: 0.22, delay: 0.1 });
    }

    /** دقات توتر خفيفة في آخر 5 ثوانٍ من المؤقت */
    playCountdownTick(secRemaining = 5) {
      if (!this._canPlay()) return;
      const urgent = Number(secRemaining) <= 2;
      this._tone({
        freq: urgent ? 1046.5 : 830.6,
        freqEnd: urgent ? 880 : 740,
        duration: urgent ? 0.095 : 0.075,
        type: "triangle",
        vol: urgent ? 0.22 : 0.15,
        delay: 0
      });
    }

    /** صوت إجابة صحيحة + تصفيق خفيف */
    playCorrect() {
      if (!this._canPlay()) return;
      this.duckFeudBgm(1100);
      this._tone({ freq: 523.25, duration: 0.14, type: "triangle", vol: 0.22, delay: 0 });
      this._tone({ freq: 659.25, duration: 0.14, type: "triangle", vol: 0.22, delay: 0.09 });
      this._tone({ freq: 783.99, duration: 0.18, type: "triangle", vol: 0.24, delay: 0.18 });
      this._tone({ freq: 1046.5, duration: 0.34, type: "sine", vol: 0.26, delay: 0.26 });
      this._applauseBurst(0.85, 0.2);
    }

    /** صوت إجابة خاطئة لطيف غير مزعج */
    playWrong() {
      if (!this._canPlay()) return;
      this.duckFeudBgm(1100);
      this._tone({ freq: 311.13, freqEnd: 246.94, duration: 0.2, type: "triangle", vol: 0.22, delay: 0 });
      this._tone({ freq: 233.08, freqEnd: 174.61, duration: 0.3, type: "sine", vol: 0.24, delay: 0.14 });
    }

    /** صوت كشف تلميح أو إجابة */
    playReveal() {
      if (!this._canPlay()) return;
      this._tone({ freq: 440, freqEnd: 659.25, duration: 0.16, type: "sine", vol: 0.16, delay: 0 });
    }

    /** صوت إعلان الفائز في نهاية الجولة */
    playWinner() {
      if (!this._canPlay()) return;
      this.duckFeudBgm(1500);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((f, idx) => {
        this._tone({
          freq: f,
          duration: idx === notes.length - 1 ? 0.65 : 0.18,
          type: idx >= 3 ? "sine" : "triangle",
          vol: 0.24,
          delay: idx * 0.11
        });
      });
      this._applauseBurst(1.25, 0.38);
    }

    /** مؤثر صوتي ليلي هادئ لدخول طور الليل في المافيا */
    playNightFall() {
      if (!this._canPlay()) return;
      this._tone({ freq: 246.94, freqEnd: 146.83, duration: 0.85, type: "sine", vol: 0.18, delay: 0 });
      this._tone({ freq: 185.0, freqEnd: 110.0, duration: 0.95, type: "triangle", vol: 0.13, delay: 0.16 });
      this._tone({ freq: 369.99, freqEnd: 293.66, duration: 0.42, type: "sine", vol: 0.08, delay: 0.08 });
    }

    /** مؤثر صوتي مشرق لإشراقة الصباح في المافيا */
    playMorningDawn() {
      if (!this._canPlay()) return;
      this._tone({ freq: 392.0, duration: 0.18, type: "triangle", vol: 0.18, delay: 0 });
      this._tone({ freq: 523.25, duration: 0.18, type: "triangle", vol: 0.2, delay: 0.11 });
      this._tone({ freq: 659.25, duration: 0.22, type: "sine", vol: 0.21, delay: 0.22 });
      this._tone({ freq: 783.99, duration: 0.45, type: "sine", vol: 0.22, delay: 0.34 });
    }

    /** مؤثر توتر درامي لفتح وكشف التصويت */
    playVoteReveal() {
      if (!this._canPlay()) return;
      this._tone({ freq: 196.0, freqEnd: 164.81, duration: 0.22, type: "triangle", vol: 0.2, delay: 0 });
      this._tone({ freq: 293.66, freqEnd: 440.0, duration: 0.28, type: "sine", vol: 0.22, delay: 0.18 });
    }

    /** مؤثر مطرقة المحكمة الدرامي لمرحلة الدفاع عن النفس في المافيا */
    playDefenseGavel() {
      if (!this._canPlay()) return;
      this._tone({ freq: 164.81, freqEnd: 98.0, duration: 0.22, type: "sawtooth", vol: 0.2, delay: 0 });
      this._tone({ freq: 164.81, freqEnd: 92.5, duration: 0.26, type: "triangle", vol: 0.22, delay: 0.24 });
      this._tone({ freq: 329.63, freqEnd: 293.66, duration: 0.35, type: "sine", vol: 0.16, delay: 0.42 });
    }

    /* ==================== لوحة مؤثرات المذيع التلفزيونية (Host Soundboard — Phase 3B) ==================== */

    /** 1) تصفيق جمهور أستوديو دافئ (~1.6 ثانية — Bandpass Noise Bursts بتصاعد وهبوط ناعم) */
    playApplause() {
      if (!this._canPlay()) return false;
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;
      try {
        this.duckFeudBgm(1650);
        const now = ctx.currentTime;
        const totalDur = 1.62;

        // طبقة تصفيق خلفية دافئة متصاعدة وهابطة بنعومة
        const bedBuf = this._createNoiseBuffer(totalDur);
        if (bedBuf) {
          const bed = ctx.createBufferSource();
          bed.buffer = bedBuf;

          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1320, now);
          bp.Q.setValueAtTime(0.85, now);

          const lp = ctx.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.setValueAtTime(3400, now);

          const bedGain = ctx.createGain();
          bedGain.gain.setValueAtTime(0.0001, now);
          bedGain.gain.linearRampToValueAtTime(0.18, now + 0.24);
          bedGain.gain.setValueAtTime(0.16, now + 1.02);
          bedGain.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

          bed.connect(bp);
          bp.connect(lp);
          lp.connect(bedGain);
          bedGain.connect(this._masterGain);
          bed.start(now);
          bed.stop(now + totalDur + 0.03);
        }

        // نبضات تصفيق فردية متداخلة (Bandpass Noise Bursts) تعطي واقعية ودفء جمهور الأستوديو
        const clapBuf = this._createNoiseBuffer(0.11);
        if (clapBuf) {
          const clapCount = 22;
          for (let i = 0; i < clapCount; i++) {
            const progress = i / (clapCount - 1);
            const onset = now + 0.03 + progress * 1.32 + Math.random() * 0.035;
            const envScale =
              progress < 0.2
                ? 0.45 + (progress / 0.2) * 0.55
                : progress > 0.72
                  ? Math.max(0.22, 1 - ((progress - 0.72) / 0.28) * 0.75)
                  : 1.0;

            const src = ctx.createBufferSource();
            src.buffer = clapBuf;

            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(1050 + Math.random() * 1450, onset);
            bp.Q.setValueAtTime(1.8 + Math.random() * 0.8, onset);

            const cg = ctx.createGain();
            cg.gain.setValueAtTime(0.0001, onset);
            cg.gain.linearRampToValueAtTime(0.125 * envScale, onset + 0.007);
            cg.gain.exponentialRampToValueAtTime(0.0001, onset + 0.088);

            src.connect(bp);
            bp.connect(cg);
            cg.connect(this._masterGain);
            src.start(onset);
            src.stop(onset + 0.095);
          }
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    /** 2) قرع طبول تشويق متصاعد قبل كشف الإجابة (~1.5 ثانية) */
    playDrumroll() {
      if (!this._canPlay()) return false;
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;
      try {
        this.duckFeudBgm(1550);
        const now = ctx.currentTime;
        const snareBuf = this._createNoiseBuffer(0.09);

        let t = 0;
        let step = 0.115;
        const rollEnd = 1.32;
        while (t < rollEnd) {
          const hitTime = now + t;
          const progress = Math.min(1, t / rollEnd);
          const amp = 0.095 + progress * 0.175;

          // جسم الطبل الدافئ
          const osc = ctx.createOscillator();
          const oscGain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(132 + progress * 38, hitTime);
          osc.frequency.exponentialRampToValueAtTime(74, hitTime + 0.06);
          oscGain.gain.setValueAtTime(0.0001, hitTime);
          oscGain.gain.linearRampToValueAtTime(amp, hitTime + 0.006);
          oscGain.gain.exponentialRampToValueAtTime(0.0001, hitTime + 0.068);
          osc.connect(oscGain);
          oscGain.connect(this._masterGain);
          osc.start(hitTime);
          osc.stop(hitTime + 0.075);

          // نقرة Snare مرشّحة Bandpass تتسارع مع التصاعد
          if (snareBuf) {
            const src = ctx.createBufferSource();
            src.buffer = snareBuf;
            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(1750 + progress * 950, hitTime);
            bp.Q.setValueAtTime(1.5, hitTime);
            const nGain = ctx.createGain();
            nGain.gain.setValueAtTime(0.0001, hitTime);
            nGain.gain.linearRampToValueAtTime(amp * 0.78, hitTime + 0.005);
            nGain.gain.exponentialRampToValueAtTime(0.0001, hitTime + 0.052);
            src.connect(bp);
            bp.connect(nGain);
            nGain.connect(this._masterGain);
            src.start(hitTime);
            src.stop(hitTime + 0.06);
          }

          t += step;
          step = Math.max(0.042, step * 0.905);
        }

        // ضربة ختامية ناعمة وحاسمة عند ~1.34s تنتهي عند ~1.55s
        const endT = now + 1.34;
        const punch = ctx.createOscillator();
        const punchGain = ctx.createGain();
        punch.type = "triangle";
        punch.frequency.setValueAtTime(165, endT);
        punch.frequency.exponentialRampToValueAtTime(58, endT + 0.16);
        punchGain.gain.setValueAtTime(0.0001, endT);
        punchGain.gain.linearRampToValueAtTime(0.28, endT + 0.008);
        punchGain.gain.exponentialRampToValueAtTime(0.0001, endT + 0.18);
        punch.connect(punchGain);
        punchGain.connect(this._masterGain);
        punch.start(endT);
        punch.stop(endT + 0.2);

        const crashBuf = this._createNoiseBuffer(0.24);
        if (crashBuf) {
          const crash = ctx.createBufferSource();
          crash.buffer = crashBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = "highpass";
          hp.frequency.setValueAtTime(2400, endT);
          const cGain = ctx.createGain();
          cGain.gain.setValueAtTime(0.0001, endT);
          cGain.gain.linearRampToValueAtTime(0.18, endT + 0.01);
          cGain.gain.exponentialRampToValueAtTime(0.0001, endT + 0.21);
          crash.connect(hp);
          hp.connect(cGain);
          cGain.connect(this._masterGain);
          crash.start(endT);
          crash.stop(endT + 0.23);
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    /** 3) نغمة هبوط ساخرة لطيفة 4 نوتات متدرجة للأسفل (Sad Trombone ~1.2 ثانية) */
    playSadTrombone() {
      if (!this._canPlay()) return false;
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;
      try {
        this.duckFeudBgm(1300);
        const now = ctx.currentTime;
        const notes = [
          { freq: 293.66, endFreq: 288.0, start: 0.0, dur: 0.23 },
          { freq: 277.18, endFreq: 271.0, start: 0.24, dur: 0.23 },
          { freq: 261.63, endFreq: 255.0, start: 0.48, dur: 0.23 },
          { freq: 246.94, endFreq: 210.0, start: 0.72, dur: 0.48 }
        ];

        notes.forEach((n, idx) => {
          const st = now + n.start;
          const osc = ctx.createOscillator();
          const body = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(n.freq, st);
          osc.frequency.exponentialRampToValueAtTime(n.endFreq, st + n.dur);

          body.type = "triangle";
          body.frequency.setValueAtTime(n.freq * 0.5, st);
          body.frequency.exponentialRampToValueAtTime(n.endFreq * 0.5, st + n.dur);

          // اهتزاز نحاسي لطيف على النوتة الأخيرة
          if (idx === 3) {
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.type = "sine";
            lfo.frequency.setValueAtTime(5.5, st);
            lfoGain.gain.setValueAtTime(4.5, st);
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
            lfo.start(st);
            lfo.stop(st + n.dur + 0.02);
          }

          lp.type = "lowpass";
          lp.frequency.setValueAtTime(1020, st);
          lp.frequency.exponentialRampToValueAtTime(idx === 3 ? 390 : 620, st + n.dur);

          const bodyGain = ctx.createGain();
          bodyGain.gain.setValueAtTime(0.35, st);

          gain.gain.setValueAtTime(0.0001, st);
          gain.gain.linearRampToValueAtTime(idx === 3 ? 0.22 : 0.19, st + 0.024);
          gain.gain.exponentialRampToValueAtTime(0.0001, st + n.dur);

          osc.connect(lp);
          body.connect(bodyGain);
          bodyGain.connect(lp);
          lp.connect(gain);
          gain.connect(this._masterGain);

          osc.start(st);
          body.start(st);
          osc.stop(st + n.dur + 0.03);
          body.stop(st + n.dur + 0.03);
        });
        return true;
      } catch (_err) {
        return false;
      }
    }

    /** 4) افتتاحية/انتصار أستوديو نحاسية ذهبية حماسية (Fanfare ~1.3 ثانية) */
    playFanfare() {
      if (!this._canPlay()) return false;
      const ctx = this._ctx;
      if (!ctx || !this._masterGain) return false;
      try {
        this.duckFeudBgm(1400);
        const now = ctx.currentTime;

        // الجملة النحاسية الصاعدة السريعة (C5 -> E5 -> G5)
        const leadNotes = [
          { freq: 523.25, start: 0.0, dur: 0.15, vol: 0.18 },
          { freq: 659.25, start: 0.14, dur: 0.15, vol: 0.19 },
          { freq: 783.99, start: 0.28, dur: 0.17, vol: 0.21 }
        ];

        leadNotes.forEach((n) => {
          const st = now + n.start;
          const brass = ctx.createOscillator();
          const sub = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          brass.type = "sawtooth";
          brass.frequency.setValueAtTime(n.freq, st);

          sub.type = "triangle";
          sub.frequency.setValueAtTime(n.freq * 0.5, st);

          lp.type = "lowpass";
          lp.frequency.setValueAtTime(1600, st);
          lp.frequency.linearRampToValueAtTime(2600, st + 0.05);
          lp.frequency.exponentialRampToValueAtTime(1500, st + n.dur);

          gain.gain.setValueAtTime(0.0001, st);
          gain.gain.linearRampToValueAtTime(n.vol, st + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, st + n.dur);

          brass.connect(lp);
          sub.connect(lp);
          lp.connect(gain);
          gain.connect(this._masterGain);

          brass.start(st);
          sub.start(st);
          brass.stop(st + n.dur + 0.03);
          sub.stop(st + n.dur + 0.03);
        });

        // كورد الانتصار النحاسي الذهبي الختامي (C5 + E5 + G5 + C6) عند 0.46s حتى ~1.30s
        const chordStart = now + 0.46;
        const chordDur = 0.84;
        const chordFreqs = [
          { freq: 523.25, vol: 0.11, type: "sawtooth" },
          { freq: 659.25, vol: 0.1, type: "sawtooth" },
          { freq: 783.99, vol: 0.11, type: "triangle" },
          { freq: 1046.5, vol: 0.14, type: "triangle" }
        ];

        const chordFilter = ctx.createBiquadFilter();
        chordFilter.type = "lowpass";
        chordFilter.frequency.setValueAtTime(1900, chordStart);
        chordFilter.frequency.linearRampToValueAtTime(3200, chordStart + 0.12);
        chordFilter.frequency.exponentialRampToValueAtTime(1600, chordStart + chordDur);
        chordFilter.connect(this._masterGain);

        chordFreqs.forEach((c) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = c.type;
          osc.frequency.setValueAtTime(c.freq, chordStart);
          g.gain.setValueAtTime(0.0001, chordStart);
          g.gain.linearRampToValueAtTime(c.vol, chordStart + 0.028);
          g.gain.setValueAtTime(c.vol * 0.85, chordStart + 0.42);
          g.gain.exponentialRampToValueAtTime(0.0001, chordStart + chordDur);
          osc.connect(g);
          g.connect(chordFilter);
          osc.start(chordStart);
          osc.stop(chordStart + chordDur + 0.03);
        });

        return true;
      } catch (_err) {
        return false;
      }
    }

    playSfx(type, meta = {}) {
      return this.playByType(type, meta);
    }

    playByType(type, meta = {}) {
      if (type === "buzzer") return this.playBuzzer();
      if (type === "correct") return this.playCorrect();
      if (type === "wrong") return this.playWrong();
      if (type === "win") return this.playWinner();
      if (type === "tick") return this.playCountdownTick(meta.secRemaining || 5);
      if (type === "reveal") return this.playReveal();
      if (type === "night") return this.playNightFall();
      if (type === "morning") return this.playMorningDawn();
      if (type === "vote-reveal") return this.playVoteReveal();
      if (type === "defense") return this.playDefenseGavel();
      if (type === "narrator-cue") return this.playNarratorChime();
      if (type === "heartbeat") return this.playHeartbeatBeat(meta);
      if (type === "applause") {
        this.playApplause();
        return true;
      }
      if (type === "drumroll") {
        this.playDrumroll();
        return true;
      }
      if (type === "sad_trombone") {
        this.playSadTrombone();
        return true;
      }
      if (type === "fanfare") {
        this.playFanfare();
        return true;
      }
      return false;
    }
  }

  const engineInstance = new TaaleelahTvAudioEngine();
  engineInstance.normalizeNameForSpeech = function (rawName, customMap) {
    return normalizeNameForSpeech(rawName, customMap !== undefined ? customMap : engineInstance._narratorPrefs.customNames);
  };
  if (typeof window !== "undefined") {
    window.TaaleelahTvAudio = engineInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { normalizeNameForSpeech, TaaleelahTvAudioEngine };
  }
})();
