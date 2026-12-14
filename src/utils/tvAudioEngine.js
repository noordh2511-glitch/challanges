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

  class TaaleelahTvAudioEngine {
    constructor() {
      this._ctx = null;
      this._masterGain = null;
      this._muted = false;
      this._narratorMuted = false;
      this._speaking = false;
      this._speechUnlocked = false;
      this._lastSpokenKey = "";
      this._preferredArabicVoice = null;
      this._activeUtterance = null;
      this._utterancePool = [];
      this._speakDelayTimer = null;
      this._speakWatchdog = null;
      this._unlocked = false;
      this._listeners = new Set();
      this._volume = 0.82;
      this._gestureBound = false;
      this._bindAutoUnlockGesture();
      this._bindSpeechVoices();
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

    stopNarrator() {
      if (this._speakDelayTimer) {
        clearTimeout(this._speakDelayTimer);
        this._speakDelayTimer = null;
      }
      if (this._speakWatchdog) {
        clearTimeout(this._speakWatchdog);
        this._speakWatchdog = null;
      }
      this._activeUtterance = null;
      try {
        if (this.isSpeechSupported() && typeof window.speechSynthesis.cancel === "function") {
          window.speechSynthesis.cancel();
        }
      } catch (_e) {}
      this._setSpeaking(false);
    }

    /**
     * فك قفل محرك النطق العربي (speechSynthesis) داخل نقرة المستخدم مباشرة (User Gesture)
     * - ضروري في Chrome / Edge / Safari / متصفحات التلفزيون حتى لا يُحظر النطق التلقائي لاحقاً
     */
    unlockSpeech({ greeting = "صوت الراوي جاهز" } = {}) {
      if (!this.isSpeechSupported()) return false;
      this._speechUnlocked = true;
      if (this._muted || this._narratorMuted) return false;
      return this.speakNarrator(greeting, {
        speechKey: `unlock:${Date.now()}`,
        force: true,
        immediate: true
      });
    }

    /** زر اختبار فوري للراوي على التلفزيون داخل نقرة المستخدم */
    testNarrator() {
      this._muted = false;
      this._narratorMuted = false;
      this.unlock({ silent: true });
      this._speechUnlocked = true;
      this._syncGain();
      this._notify();
      return this.speakNarrator("مرحباً بكم في تعليلة تي في... صوت الراوي يعمل بنجاح!", {
        speechKey: `test:${Date.now()}`,
        force: true,
        immediate: true
      });
    }

    /**
     * نطق جمل الراوي باللغة العربية على شاشة التلفزيون فقط (Web Speech API)
     * - يعالج خطأ Chrome الشهير عبر تأخير 80ms بعد cancel() قبل speak() (ما عدا عند نقرة المستخدم المباشرة immediate: true).
     * - يحتفظ بمرجع قوي للـ SpeechSynthesisUtterance لمنع حذفه بالـ Garbage Collector.
     * - لا يُلغي النطق أبداً إذا كانت قائمة getVoices() فارغة، بل يضبط lang = "ar-SA" ليستخدم المتصفح الصوت الافتراضي/السحابي.
     * - يفحص speechSynthesis.paused وينفذ resume() قبل النطق.
     */
    speakNarrator(text, { speechKey = "", force = false, immediate = false } = {}) {
      const clean = String(text || "").replace(/\s+/g, " ").trim();
      if (!clean) return false;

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
        this.playNarratorCue();
        this._setSpeaking(true);
        this._speakWatchdog = setTimeout(() => {
          this._speakWatchdog = null;
          this._setSpeaking(false);
        }, 2100);
        return false;
      }

      const synth = window.speechSynthesis;
      const hadActiveSpeech = Boolean(synth.speaking || synth.pending);

      const dispatchUtterance = () => {
        if (this._muted || this._narratorMuted) {
          this._setSpeaking(false);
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

          const releaseUtterance = () => {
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
          this.playNarratorCue();
          this._setSpeaking(false);
          return false;
        }
      };

      if (immediate) {
        // داخل نقرة المستخدم مباشرة (User Gesture): ننطق في نفس الـ tick لفك قفل Autoplay
        try {
          if (hadActiveSpeech) synth.cancel();
        } catch (_e) {}
        return dispatchUtterance();
      }

      // خارج نقرة المستخدم: ننفذ cancel() ثم ننتظر 80ms لتفادي خطأ Chrome الشهير في إسقاط speak() الفوري بعد cancel()
      try {
        synth.cancel();
      } catch (_e) {}
      this._speakDelayTimer = setTimeout(() => {
        this._speakDelayTimer = null;
        dispatchUtterance();
      }, 80);
      return true;
    }

    /** نغمة راوي خفيفة وأنيقة عند الانتقال بين أدوار الليل أو كبديل صامت عند غياب الصوت العربي */
    playNarratorCue() {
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
      this._tone({ freq: 523.25, duration: 0.14, type: "triangle", vol: 0.22, delay: 0 });
      this._tone({ freq: 659.25, duration: 0.14, type: "triangle", vol: 0.22, delay: 0.09 });
      this._tone({ freq: 783.99, duration: 0.18, type: "triangle", vol: 0.24, delay: 0.18 });
      this._tone({ freq: 1046.5, duration: 0.34, type: "sine", vol: 0.26, delay: 0.26 });
      this._applauseBurst(0.85, 0.2);
    }

    /** صوت إجابة خاطئة لطيف غير مزعج */
    playWrong() {
      if (!this._canPlay()) return;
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
      if (type === "narrator-cue") return this.playNarratorCue();
      return false;
    }
  }

  window.TaaleelahTvAudio = new TaaleelahTvAudioEngine();
})();
