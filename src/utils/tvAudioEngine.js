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
      this._unlocked = false;
      this._listeners = new Set();
      this._volume = 0.82;
      this._gestureBound = false;
      this._bindAutoUnlockGesture();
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
        muted: this._muted,
        effectiveOn: this._unlocked && !this._muted
      };
    }

    isUnlocked() {
      return this._unlocked;
    }

    isMuted() {
      return this._muted;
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
      this._syncGain();
      this._notify();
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
      return false;
    }
  }

  window.TaaleelahTvAudio = new TaaleelahTvAudioEngine();
})();
