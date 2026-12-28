/**
 * وحدة المُقدّم الناطق لمنصة «تعليلة» (Hands-Free Voice Host TTS — Phase I2)
 * - تعتمد على Web Speech API العربي مع اختيار أفضل صوت عربي متاح (ar-SA > ar-JO > ar-EG > ar-*)
 * - تحفظ التفضيلات في localStorage تحت taaleelah_voice_host_prefs_v1
 * - تنظّف النصوص من الإيموجيز والروابط والرموز الزائدة والفواصل المتكررة قبل النطق
 * - تمنع القراءة التلقائية عند وجود مقطع صوتي أو فيديو (hasMediaAudio) مع السماح بالقراءة اليدوية (force: true)
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "taaleelah_voice_host_prefs_v1";
  const DEFAULT_PREFS = Object.freeze({
    autoRead: false,
    rate: 1.0,
    voiceURI: "",
    readAnswerOnReveal: false
  });
  const VALID_RATES = [0.85, 1.0, 1.2];

  let cachedVoices = [];
  let speakingState = false;
  let activeMode = "idle"; // "idle" | "question" | "answer"
  let currentUtterance = null;
  let utteranceSeq = 0;
  let listenersAttached = false;
  const stateListeners = new Set();

  function getSpeechSynthesisApi() {
    try {
      if (
        global &&
        typeof global.speechSynthesis === "object" &&
        global.speechSynthesis !== null &&
        typeof global.speechSynthesis.speak === "function" &&
        typeof global.speechSynthesis.cancel === "function" &&
        typeof global.SpeechSynthesisUtterance === "function"
      ) {
        return global.speechSynthesis;
      }
    } catch (_err) {}
    return null;
  }

  function isSupported() {
    return Boolean(getSpeechSynthesisApi());
  }

  function normalizeRate(rawRate) {
    const num = Number(rawRate);
    if (!Number.isFinite(num)) return DEFAULT_PREFS.rate;
    const clamped = Math.max(0.6, Math.min(1.5, num));
    // تقريب لأقرب سرعة قياسية إن كانت قريبة جداً منها
    for (let i = 0; i < VALID_RATES.length; i++) {
      if (Math.abs(clamped - VALID_RATES[i]) < 0.03) {
        return VALID_RATES[i];
      }
    }
    return Math.round(clamped * 100) / 100;
  }

  function normalizePrefs(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      autoRead: Boolean(src.autoRead),
      rate: normalizeRate(src.rate !== undefined ? src.rate : DEFAULT_PREFS.rate),
      voiceURI: typeof src.voiceURI === "string" ? src.voiceURI.trim().slice(0, 240) : "",
      readAnswerOnReveal: Boolean(src.readAnswerOnReveal)
    };
  }

  function loadPrefsFromStorage() {
    try {
      if (global && global.localStorage && typeof global.localStorage.getItem === "function") {
        const raw = global.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return normalizePrefs(JSON.parse(raw));
        }
      }
    } catch (_err) {}
    return Object.assign({}, DEFAULT_PREFS);
  }

  let prefs = loadPrefsFromStorage();

  function savePrefsToStorage(nextPrefs) {
    try {
      if (global && global.localStorage && typeof global.localStorage.setItem === "function") {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPrefs));
      }
    } catch (_err) {}
  }

  function getPrefs() {
    return Object.assign({}, prefs);
  }

  function getLocalePriority(lang) {
    const norm = String(lang || "").trim().replace(/_/g, "-").toLowerCase();
    if (norm === "ar-sa") return 0;
    if (norm === "ar-jo") return 1;
    if (norm === "ar-eg") return 2;
    if (norm === "ar") return 3;
    if (norm.startsWith("ar-")) return 4;
    return 99;
  }

  function getVoiceQualityScore(voice) {
    const name = String((voice && voice.name) || "").toLowerCase();
    let score = 0;
    if (/natural|neural|online|google|microsoft|maged|tarik|laila|hoda|naayf|zariyah|hamed/.test(name)) {
      score += 10;
    }
    if (voice && voice.localService) {
      score += 2;
    }
    if (voice && voice.default) {
      score += 1;
    }
    return score;
  }

  function refreshVoicesList() {
    const synth = getSpeechSynthesisApi();
    if (!synth || typeof synth.getVoices !== "function") {
      cachedVoices = [];
      return cachedVoices;
    }
    try {
      const all = synth.getVoices();
      if (!Array.isArray(all)) {
        cachedVoices = [];
        return cachedVoices;
      }
      const arabic = all.filter((v) => v && /^ar(?:[-_]|$)/i.test(String(v.lang || "").trim()));
      arabic.sort((a, b) => {
        const pDiff = getLocalePriority(a.lang) - getLocalePriority(b.lang);
        if (pDiff !== 0) return pDiff;
        const qDiff = getVoiceQualityScore(b) - getVoiceQualityScore(a);
        if (qDiff !== 0) return qDiff;
        return String(a.name || "").localeCompare(String(b.name || ""), "ar");
      });
      cachedVoices = arabic;
    } catch (_err) {
      cachedVoices = [];
    }
    return cachedVoices;
  }

  function ensureVoicesListener() {
    if (listenersAttached) return;
    const synth = getSpeechSynthesisApi();
    if (!synth) return;
    listenersAttached = true;
    const handleVoicesChanged = () => {
      refreshVoicesList();
      emitStateChange();
    };
    try {
      if (typeof synth.addEventListener === "function") {
        synth.addEventListener("voiceschanged", handleVoicesChanged);
      } else {
        const prev = synth.onvoiceschanged;
        synth.onvoiceschanged = function (ev) {
          if (typeof prev === "function") {
            try {
              prev.call(this, ev);
            } catch (_e) {}
          }
          handleVoicesChanged();
        };
      }
    } catch (_err) {}
    refreshVoicesList();
  }

  function getArabicVoices() {
    ensureVoicesListener();
    if (cachedVoices.length === 0) {
      refreshVoicesList();
    }
    return cachedVoices.map((v) => ({
      voiceURI: String(v.voiceURI || v.name || ""),
      name: String(v.name || v.voiceURI || "صوت عربي"),
      lang: String(v.lang || "ar"),
      localService: Boolean(v.localService),
      default: Boolean(v.default)
    }));
  }

  function resolveSelectedNativeVoice() {
    ensureVoicesListener();
    if (cachedVoices.length === 0) {
      refreshVoicesList();
    }
    if (cachedVoices.length === 0) return null;
    if (prefs.voiceURI) {
      const exact = cachedVoices.find(
        (v) => v && (v.voiceURI === prefs.voiceURI || v.name === prefs.voiceURI)
      );
      if (exact) return exact;
    }
    return cachedVoices[0] || null;
  }

  /**
   * تنظيف النص العربي قبل النطق:
   * - إزالة الروابط URLs
   * - إزالة الإيموجيز والرموز التصويرية
   * - إزالة الرموز الزائدة غير المنطوقة
   * - توحيد علامات الترقيم والفواصل المتكررة والمسافات
   */
  function sanitizeText(rawText) {
    if (typeof rawText !== "string") return "";
    let text = rawText;

    // 1) إزالة الروابط الكاملة والمختصرة
    text = text.replace(/\b(?:https?:\/\/|www\.)[^\s<>"')\]}]+/gi, " ");

    // 2) إزالة الإيموجيز والرموز التصويرية ومحددات العرض (مع الحفاظ الكامل على الأرقام 0-9 و ٠-٩)
    text = text.replace(/[0-9#*]\uFE0F?\u20E3/g, " ");
    try {
      text = text.replace(
        /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F\u20E3]/gu,
        " "
      );
    } catch (_reErr) {
      text = text.replace(
        /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\u200D\uFE0E\uFE0F\u20E3]/g,
        " "
      );
    }

    // 3) إزالة الرموز الزخرفية والرموز غير المنطوقة
    text = text.replace(/[•●◆◇■□▪▫★☆✦✧➤➜➔→←↑↓↔⇒⇐✓✔✕✖✗✘⚡⭐🔥🎯💡🎤🎙📺🎧🔊🔇🏆👑]/g, " ");
    text = text.replace(/[*_~`^|\\<>«»“”„‟‹›\[\]{}]/g, " ");
    text = text.replace(/(?:^|\s)[#]+(?=\S)/g, " ");
    text = text.replace(/[-–—=]{2,}/g, " ، ");
    text = text.replace(/\(\s*\)/g, " ");

    // 4) تقليص علامات الترقيم والفواصل المتكررة
    text = text.replace(/[؟?]+/g, "؟");
    text = text.replace(/!+/g, "!");
    text = text.replace(/\.{2,}/g, ".");
    text = text.replace(/[،,]+/g, "،");
    text = text.replace(/[؛;]+/g, "؛");
    text = text.replace(/:+/g, ":");
    text = text.replace(/([،؛:.!؟])(?:\s*[،؛:.!؟])+/g, "$1");

    // 5) تنظيف الفراغات وعلامات البداية والنهاية غير الضرورية
    text = text.replace(/\s+([،؛:.!؟])/g, "$1");
    text = text.replace(/([،؛:.!؟])([^\s])/g, "$1 $2");
    text = text.replace(/\s+/g, " ").trim();
    text = text.replace(/^[،؛:.\-–—\s]+/, "").replace(/[،؛\-–—\s]+$/, "").trim();

    return text;
  }

  function getStateSnapshot() {
    return {
      speaking: speakingState,
      mode: activeMode,
      supported: isSupported(),
      prefs: getPrefs(),
      voicesCount: cachedVoices.length
    };
  }

  function emitStateChange() {
    const snap = getStateSnapshot();
    stateListeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (_err) {}
    });
  }

  function setSpeaking(nextSpeaking, nextMode) {
    const boolVal = Boolean(nextSpeaking);
    const modeVal = boolVal ? (nextMode || "question") : "idle";
    if (speakingState === boolVal && activeMode === modeVal) return;
    speakingState = boolVal;
    activeMode = modeVal;
    emitStateChange();
  }

  function isSpeaking() {
    return Boolean(speakingState);
  }

  function stop() {
    utteranceSeq += 1;
    currentUtterance = null;
    const synth = getSpeechSynthesisApi();
    if (synth) {
      try {
        synth.cancel();
      } catch (_err) {}
    }
    setSpeaking(false, "idle");
  }

  function speakRaw(cleanText, mode) {
    const synth = getSpeechSynthesisApi();
    if (!synth || !cleanText) return false;

    utteranceSeq += 1;
    const mySeq = utteranceSeq;

    try {
      synth.cancel();
    } catch (_err) {}

    try {
      const UtteranceCtor = global.SpeechSynthesisUtterance;
      const utter = new UtteranceCtor(cleanText);
      const selectedVoice = resolveSelectedNativeVoice();

      utter.lang = (selectedVoice && selectedVoice.lang) || "ar-SA";
      utter.rate = normalizeRate(prefs.rate);
      utter.pitch = 1.0;
      utter.volume = 1.0;
      if (selectedVoice) {
        utter.voice = selectedVoice;
      }

      currentUtterance = utter;
      setSpeaking(true, mode);

      utter.onstart = () => {
        if (mySeq !== utteranceSeq) return;
        setSpeaking(true, mode);
      };
      utter.onend = () => {
        if (mySeq !== utteranceSeq) return;
        currentUtterance = null;
        setSpeaking(false, "idle");
      };
      utter.onerror = () => {
        if (mySeq !== utteranceSeq) return;
        currentUtterance = null;
        setSpeaking(false, "idle");
      };

      synth.speak(utter);
      return true;
    } catch (_err) {
      if (mySeq === utteranceSeq) {
        currentUtterance = null;
        setSpeaking(false, "idle");
      }
      return false;
    }
  }

  /**
   * نطق نص السؤال:
   * - قاعدة أمان: إذا كان hasMediaAudio === true ولم يكن force === true يتم تخطي القراءة لتجنب التداخل مع مقطع الصوت أو الفيديو.
   */
  function speakQuestion(text, options) {
    const opts = options && typeof options === "object" ? options : {};
    const hasMediaAudio = Boolean(opts.hasMediaAudio);
    const force = Boolean(opts.force);

    if (hasMediaAudio && !force) {
      return false;
    }
    if (!isSupported()) {
      return false;
    }

    const clean = sanitizeText(String(text || ""));
    if (!clean) {
      return false;
    }

    return speakRaw(clean, "question");
  }

  function speakAnswer(text) {
    if (!isSupported()) {
      return false;
    }
    const clean = sanitizeText(String(text || ""));
    if (!clean) {
      return false;
    }
    const spoken = /^الإجابة\b/.test(clean) ? clean : `الإجابة الصحيحة: ${clean}`;
    return speakRaw(spoken, "answer");
  }

  function setPrefs(partial) {
    const next = normalizePrefs(Object.assign({}, prefs, partial && typeof partial === "object" ? partial : {}));
    prefs = next;
    savePrefsToStorage(next);
    emitStateChange();
    return getPrefs();
  }

  function onStateChange(fn) {
    if (typeof fn !== "function") {
      return function noop() {};
    }
    stateListeners.add(fn);
    return function unsubscribe() {
      stateListeners.delete(fn);
    };
  }

  // تهيئة مستمع الأصوات عند تحميل الوحدة في المتصفح
  if (isSupported()) {
    ensureVoicesListener();
  }

  const api = Object.freeze({
    STORAGE_KEY,
    DEFAULT_PREFS,
    VALID_RATES,
    isSupported,
    getPrefs,
    setPrefs,
    getArabicVoices,
    isSpeaking,
    speakQuestion,
    speakAnswer,
    stop,
    onStateChange,
    sanitizeText
  });

  if (global) {
    global.TaaleelahVoiceHost = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
