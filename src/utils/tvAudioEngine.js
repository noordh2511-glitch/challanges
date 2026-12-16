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
      this._bindAutoUnlockGesture();
      this._bindSpeechVoices();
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
        const found = this._findBestArabicVoice();
        if (found) this._preferredArabicVoice = found;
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
      try {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        if (!Array.isArray(voices) || voices.length === 0) return null;
        const arVoices = voices.filter((v) => {
          const lang = String((v && v.lang) || "").toLowerCase();
          const name = String((v && v.name) || "").toLowerCase();
          return lang.startsWith("ar") || name.includes("arabic") || name.includes("عرب");
        });
        if (arVoices.length === 0) return null;

        const scoreVoice = (v) => {
          const lang = String(v.lang || "").toLowerCase();
          const name = String(v.name || "").toLowerCase();
          let score = 10;
          if (lang.startsWith("ar-sa")) score += 50;
          else if (lang.startsWith("ar-jo")) score += 44;
          else if (lang.startsWith("ar-ae") || lang.startsWith("ar-kw") || lang.startsWith("ar-qa")) score += 38;
          else if (lang.startsWith("ar-eg")) score += 30;
          else if (lang.startsWith("ar")) score += 20;
          if (name.includes("natural") || name.includes("neural") || name.includes("google") || name.includes("hamed") || name.includes("zariyah") || name.includes("majed") || name.includes("maged")) {
            score += 18;
          }
          if (v.localService) score += 5;
          return score;
        };

        arVoices.sort((a, b) => scoreVoice(b) - scoreVoice(a));
        return arVoices[0] || null;
      } catch (_e) {
        return null;
      }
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
        effectiveOn: this._unlocked && !this._muted,
        narratorEffectiveOn: !this._muted && !this._narratorMuted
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

    setMuted(muted) {
      const next = Boolean(muted);
      if (this._muted === next) return;
      this._muted = next;
      if (this._muted) {
        this.stopNarrator();
        this.stopFeudAnnouncer();
        if (this._feudBgmAudio && !this._feudBgmAudio.paused) {
          try { this._feudBgmAudio.pause(); } catch (_e) {}
        }
      } else if (this._feudBgmWantPlaying && !this._feudBgmMuted) {
        this.startFeudBgm();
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
      this._notify();
    }

    stopNarrator({ clearQueue = true, reason = "explicit" } = {}) {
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

      const item = {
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
     * نطق جمل الراوي باللغة العربية على شاشة التلفزيون فقط (Web Speech API)
     * - يعالج خطأ Chrome الشهير عبر تأخير 80ms بعد cancel() قبل speak() (ما عدا عند نقرة المستخدم المباشرة immediate: true).
     * - يحتفظ بمرجع قوي للـ SpeechSynthesisUtterance لمنع حذفه بالـ Garbage Collector.
     * - لا يُلغي النطق أبداً إذا كانت قائمة getVoices() فارغة، بل يضبط lang = "ar-SA" ليستخدم المتصفح الصوت الافتراضي/السحابي.
     * - يفحص speechSynthesis.paused وينفذ resume() قبل النطق.
     */
    speakNarrator(text, { speechKey = "", force = false, immediate = false, onComplete = null } = {}) {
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

        const voice = this._preferredArabicVoice || this._findBestArabicVoice();
        if (voice) this._preferredArabicVoice = voice;

        try {
          const utt = new window.SpeechSynthesisUtterance(clean);
          utt.lang = (voice && voice.lang) || "ar-SA";
          if (voice) {
            utt.voice = voice;
          }
          utt.rate = 0.92;
          utt.pitch = 0.92;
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
              this._setSpeaking(false);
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
        audio.volume = this._feudBgmDuckTimer ? this._feudBgmDuckVol : this._feudBgmDefaultVol;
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
        if (this._feudBgmAudio && !this._feudBgmAudio.paused && !this._feudBgmMuted && !this._muted) {
          this._rampFeudBgmVolume(this._feudBgmDefaultVol, 320);
        }
      }, Math.max(250, Number(durationMs) || 1100));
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
      return false;
    }
  }

  window.TaaleelahTvAudio = new TaaleelahTvAudioEngine();
})();
