/**
 * محرك مشغّل مشاهد الفيديو التفاعلي بنظام المرحلتين (Zero-Leak Video Player) لمنصة «تعليلة / ميدان»
 * (AlMaidanVideoScenePlayer)
 * - يدعم مصدرين بسلاسة:
 *   1) videoType: "mp4"     -> عنصر <video playsinline> مع قص وقفل دقيق عبر timeupdate و seeking وحماية MediaSession
 *   2) videoType: "youtube" -> YouTube IFrame Player API مع قص الحواف ومنع النقر ومراقبة فائقة الدقة + حد أمان end
 * - نظام المرحلتين لمنع حرق الإجابة (Zero-Leak):
 *   • المرحلة 1 (قبل «إظهار الإجابة»):
 *     - يقرأ questionEndTime (أو stopBeforeAnswer؛ وإن غابا يستخدم endTime مؤقتاً).
 *     - يوقف الفيديو فوراً (pause) عند questionEndTime ويمنع أي سحب (Seek) لما بعده (clamp تلقائي).
 *     - يُظهر في شريط التقدم مدة مقطع السؤال فقط (questionEndTime - startTime) دون كشف طول الملف الكامل.
 *     - يُظهر طبقة أنيقة فوق الفيديو: «انتهى مقطع السؤال — ما إجابتك؟» مع زر «إعادة المشهد».
 *   • المرحلة 2 (بعد «إظهار الإجابة»):
 *     - ينفك القفل ويظهر زر «شاهد الجواب بالمشهد ▶» لتشغيل المشهد من questionEndTime حتى answerEndTime
 *       (أو revealEndTime أو نهاية الفيديو).
 */
(function () {
  "use strict";

  const DEFAULT_MAX_REPLAYS = 2;
  let _ytApiPromise = null;

  function extractYouTubeId(rawVal) {
    if (
      window.SeenJeemSheetSanitizer &&
      typeof window.SeenJeemSheetSanitizer.extractYouTubeVideoId === "function"
    ) {
      return window.SeenJeemSheetSanitizer.extractYouTubeVideoId(rawVal);
    }
    if (rawVal === undefined || rawVal === null) return "";
    const str = String(rawVal).trim();
    if (!str) return "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const patterns = [
      /(?:youtube\.com\/watch\?[^#\s]*[?&]v=|youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/i,
      /youtu\.be\/([a-zA-Z0-9_-]{11})/i,
      /youtube\.com\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/i,
      /youtube-nocookie\.com\/embed\/([a-zA-Z0-9_-]{11})/i
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = str.match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    return "";
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSeconds(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function formatPreciseSeconds(sec) {
    const num = Math.max(0, Number(sec) || 0);
    const m = Math.floor(num / 60);
    const r = num - m * 60;
    const whole = Math.floor(r);
    const tenth = Math.floor((r - whole) * 10);
    return `${m}:${String(whole).padStart(2, "0")}.${tenth}`;
  }

  function parseOptionalFiniteNumber(raw) {
    if (raw === undefined || raw === null || raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function resolveVideoConfig(q) {
    const src = q && typeof q === "object" ? q : {};
    const rawUrl = String(src.videoUrl || "").trim();
    const rawId = String(src.videoId || "").trim();
    const extractedId = extractYouTubeId(rawId) || extractYouTubeId(rawUrl);
    const rawType = String(src.videoType || "").trim().toLowerCase();
    const videoType =
      rawType === "youtube" || rawType === "mp4"
        ? rawType
        : extractedId && (!rawUrl || Boolean(extractYouTubeId(rawUrl)))
          ? "youtube"
          : "mp4";
    const videoMode =
      String(src.videoMode || "").trim().toLowerCase() === "complete-scene"
        ? "complete-scene"
        : "scene-question";

    const parsedStart = parseOptionalFiniteNumber(src.startTime);
    const startTime = parsedStart !== null && parsedStart >= 0 ? parsedStart : 0;

    // أولوية نقطة التوقف قبل الجواب: questionEndTime -> stopBeforeAnswer -> endTime (مؤقتاً)
    const rawQuestionEnd = parseOptionalFiniteNumber(src.questionEndTime);
    const rawStopBefore = parseOptionalFiniteNumber(src.stopBeforeAnswer);
    const rawLegacyEnd = parseOptionalFiniteNumber(src.endTime);

    const explicitQuestionEnd =
      rawQuestionEnd !== null && rawQuestionEnd > startTime
        ? rawQuestionEnd
        : rawStopBefore !== null && rawStopBefore > startTime
          ? rawStopBefore
          : null;

    const legacyEnd = rawLegacyEnd !== null && rawLegacyEnd > startTime ? rawLegacyEnd : null;
    const questionEndTime = explicitQuestionEnd !== null ? explicitQuestionEnd : legacyEnd;
    const endTime = questionEndTime;

    // بداية ونهاية مقطع الجواب بعد فك القفل:
    // answerStartTime (اختياري، الافتراضي questionEndTime)
    // answerEndTime -> revealEndTime -> (endTime إن كان أكبر من questionEndTime الصريح) -> null (نهاية الفيديو)
    const rawAnswerStart = parseOptionalFiniteNumber(src.answerStartTime);
    const rawAnswerEnd = parseOptionalFiniteNumber(src.answerEndTime);
    const rawRevealEnd = parseOptionalFiniteNumber(src.revealEndTime);
    let answerStartTime = questionEndTime !== null ? questionEndTime : null;
    if (questionEndTime !== null && rawAnswerStart !== null && rawAnswerStart >= 0) {
      answerStartTime = rawAnswerStart;
    }
    let answerEndTime = null;
    if (questionEndTime !== null) {
      const minRevealStart = answerStartTime !== null ? answerStartTime : questionEndTime;
      if (rawAnswerEnd !== null && rawAnswerEnd > minRevealStart) {
        answerEndTime = rawAnswerEnd;
      } else if (rawRevealEnd !== null && rawRevealEnd > minRevealStart) {
        answerEndTime = rawRevealEnd;
      } else if (explicitQuestionEnd !== null && legacyEnd !== null && legacyEnd > explicitQuestionEnd) {
        answerEndTime = legacyEnd;
      }
    }
    const revealEndTime = answerEndTime;

    // نظام المرحلتين فعّال دائماً عند وجود نقطة توقف قبل الجواب (حتى لأسئلة scene-question أو بدون answerEndTime)
    const hasRevealSegment = questionEndTime !== null;

    return {
      videoType,
      videoUrl: rawUrl,
      videoId: extractedId,
      videoMode,
      startTime,
      questionEndTime,
      stopBeforeAnswer: questionEndTime,
      endTime,
      answerStartTime,
      answerEndTime,
      revealEndTime,
      hasExplicitQuestionEnd: explicitQuestionEnd !== null,
      hasRevealSegment,
      badgeIcon: videoMode === "complete-scene" ? "🎬" : "🎥",
      badgeLabel: videoMode === "complete-scene" ? "أكمل المشهد" : "سؤال على المشهد"
    };
  }

  let _ytPreconnected = false;
  function preconnectYouTube() {
    if (_ytPreconnected || typeof document === "undefined" || !document.head) return;
    _ytPreconnected = true;
    const origins = [
      "https://www.youtube.com",
      "https://www.youtube-nocookie.com",
      "https://i.ytimg.com"
    ];
    origins.forEach((href) => {
      try {
        if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) return;
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = href;
        link.crossOrigin = "anonymous";
        document.head.appendChild(link);
      } catch (_e) {}
    });
  }

  function ensureYouTubeIframeAPI() {
    preconnectYouTube();
    if (window.YT && typeof window.YT.Player === "function") {
      return Promise.resolve(window.YT);
    }
    if (_ytApiPromise) return _ytApiPromise;

    _ytApiPromise = new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          _ytApiPromise = null;
          reject(new Error("تعذّر تحميل مشغّل يوتيوب (انتهت مهلة الاتصال)."));
        }
      }, 12000);

      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        try {
          if (typeof prevReady === "function") prevReady();
        } catch (_e) {}
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(window.YT);
        }
      };

      const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        tag.onerror = () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            _ytApiPromise = null;
            reject(new Error("تعذّر تحميل واجهة يوتيوب (YouTube IFrame API)."));
          }
        };
        document.head.appendChild(tag);
      } else {
        const poll = setInterval(() => {
          if (window.YT && typeof window.YT.Player === "function") {
            clearInterval(poll);
            if (!done) {
              done = true;
              clearTimeout(timer);
              resolve(window.YT);
            }
          }
        }, 120);
      }
    });

    return _ytApiPromise;
  }

  function formatYouTubeError(code) {
    const num = Number(code);
    if (num === 101 || num === 150) {
      return `مقطع اليوتيوب يمنع التضمين داخل التطبيقات (Error ${num}).`;
    }
    if (num === 100) {
      return "مقطع اليوتيوب محذوف أو مضبوط كفيديو خاص (Error 100).";
    }
    if (num === 2) {
      return "معرّف فيديو اليوتيوب غير صالح (Error 2).";
    }
    if (num === 5) {
      return "تعذّر تشغيل مقطع اليوتيوب داخل هذا المتصفح (Error 5).";
    }
    return `تعذّر تحميل مقطع اليوتيوب (Error ${num || "غير معروف"}).`;
  }

  /**
   * تركيب مشغّل فيديو مشهدي داخل أي حاوية (شاشة اللعب / شاشة TV / استوديو الأسئلة)
   */
  function mount(containerEl, options = {}) {
    if (!containerEl) return null;

    const cfg = resolveVideoConfig(options);
    const maxReplays =
      options.maxReplays === Infinity
        ? Infinity
        : Number.isFinite(Number(options.maxReplays))
          ? Math.max(0, Number(options.maxReplays))
          : DEFAULT_MAX_REPLAYS;
    const isPreview = Boolean(options.isPreview);
    const freeScrubPreview = Boolean(options.freeScrubPreview);
    const isTvMode = Boolean(options.isTvMode);
    const hideOverlayModeBadge = options.showOverlayModeBadge !== true;
    const hasRevealAnswerAction = !isTvMode && typeof options.onRevealAnswerClick === "function";
    const autoplay = options.autoplay !== false;

    const state = {
      destroyed: false,
      status: "loading", // "loading" | "awaiting-play" | "playing" | "paused" | "ended" | "error"
      segment: "main", // "main" | "reveal" | "free"
      muted: Boolean(options.muted),
      replaysUsed: 0,
      hasEndedOnce: false,
      answerRevealed: Boolean(options.answerRevealed),
      hasError: false,
      errorMessage: "",
      currentTime: freeScrubPreview ? cfg.startTime : cfg.startTime,
      duration: 0,
      activeStart: freeScrubPreview ? 0 : cfg.startTime,
      activeEnd: freeScrubPreview ? null : cfg.questionEndTime,
      freeModeActive: freeScrubPreview
    };

    const uid = `vsp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    containerEl.innerHTML = `
      <div class="vsp-shell${isTvMode ? " is-tv-mode" : ""}${isPreview ? " is-preview-mode" : ""}" data-vsp-id="${uid}">
        <div class="vsp-viewport">
          <div class="vsp-media-slot" id="${uid}-media"></div>
          <div class="vsp-top-spoiler-mask" aria-hidden="true"></div>
          <div class="vsp-click-shield" id="${uid}-shield" aria-hidden="true"></div>

          <div class="vsp-top-badges">
            ${
              !hideOverlayModeBadge
                ? `<span class="vsp-mode-badge ${cfg.videoMode === "complete-scene" ? "is-complete" : "is-question"}">
                     ${cfg.badgeIcon} ${cfg.badgeLabel}
                   </span>`
                : ""
            }
            <span class="vsp-segment-badge" id="${uid}-seg-badge" hidden>🎬 مشهد الإجابة</span>
          </div>

          <div class="vsp-loading-overlay" id="${uid}-loading" aria-live="polite">
            <span class="visual-loading-spinner" aria-hidden="true"></span>
            <span class="vsp-loading-text">جاري تجهيز المشهد...</span>
          </div>

          <div class="vsp-start-overlay" id="${uid}-start-overlay" hidden>
            <button type="button" class="btn btn-primary btn-lg vsp-big-play-btn" id="${uid}-btn-start">
              ▶ تشغيل المشهد
            </button>
          </div>

          <div class="vsp-ended-overlay" id="${uid}-ended-overlay" hidden>
            <div class="vsp-ended-card">
              <div class="vsp-ended-icon" aria-hidden="true">🎬</div>
              <span class="vsp-ended-title" id="${uid}-ended-title">
                انتهى مقطع السؤال — ما إجابتك؟
              </span>
              ${
                !isTvMode
                  ? `<div class="vsp-ended-actions">
                       <button type="button" class="btn btn-amber btn-sm vsp-replay-btn" id="${uid}-btn-replay">
                         🔄 إعادة المشهد
                       </button>
                       <button type="button" class="btn btn-primary btn-sm vsp-watch-answer-btn" id="${uid}-btn-watch-answer" hidden>
                         شاهد الجواب بالمشهد ▶
                       </button>
                       ${
                         hasRevealAnswerAction
                           ? `<button type="button" class="btn btn-primary btn-sm vsp-reveal-answer-btn" id="${uid}-btn-reveal-answer"${state.answerRevealed ? " hidden" : ""}>
                                👁️ إظهار الإجابة
                              </button>`
                           : ""
                       }
                       <button type="button" class="btn btn-secondary btn-xs vsp-mute-overlay-btn" id="${uid}-btn-mute-ended" title="كتم أو تشغيل الصوت">
                         ${state.muted ? "🔇" : "🔊"}
                       </button>
                     </div>`
                  : `<span class="vsp-replay-hint" id="${uid}-replay-hint">⏱️ بدأ العدّ التنازلي للإجابة</span>`
              }
              ${!isTvMode ? `<span class="vsp-replay-hint" id="${uid}-replay-hint"></span>` : ""}
            </div>
          </div>

          <div class="vsp-error-overlay" id="${uid}-error-overlay" hidden role="alert">
            <div class="vsp-error-card">
              <div class="vsp-error-icon" aria-hidden="true">⚠️</div>
              <div class="vsp-error-title">تعذّر تشغيل مقطع الفيديو</div>
              <p class="vsp-error-desc" id="${uid}-error-desc"></p>
              ${
                !isTvMode
                  ? `<div class="vsp-error-actions">
                       <button type="button" class="btn btn-secondary btn-xs" id="${uid}-btn-retry">🔄 إعادة المحاولة</button>
                       ${
                         typeof options.onFreeSwapClick === "function"
                           ? `<button type="button" class="btn btn-amber btn-sm" id="${uid}-btn-free-swap">🔄 تبديل السؤال مجاناً (بدون خصم)</button>`
                           : ""
                       }
                     </div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="vsp-control-bar" id="${uid}-bar">
          <div class="vsp-progress-wrap">
            <div class="vsp-progress-track${!isTvMode ? " is-seekable" : ""}" id="${uid}-prog-track" role="slider" tabindex="${isTvMode ? "-1" : "0"}" aria-label="شريط تقدم مقطع الفيديو" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <div class="vsp-progress-fill" id="${uid}-prog-fill" style="width:0%"></div>
              <div class="vsp-progress-thumb" id="${uid}-prog-thumb" style="left:0%"></div>
            </div>
            <span class="vsp-time-readout" id="${uid}-time">0:00 / 0:00</span>
          </div>
          ${
            !isTvMode
              ? `<div class="vsp-bar-actions">
                   <button type="button" class="btn btn-primary btn-xxs vsp-bar-play-btn" id="${uid}-btn-bar-play" hidden>
                     ▶ تشغيل
                   </button>
                   ${
                     freeScrubPreview
                       ? `<button type="button" class="btn btn-secondary btn-xxs vsp-bar-pause-btn" id="${uid}-btn-bar-pause" hidden>
                            ⏸ إيقاف مؤقت
                          </button>`
                       : ""
                   }
                   <button type="button" class="btn btn-amber btn-xxs vsp-bar-replay-btn" id="${uid}-btn-bar-replay" hidden>
                     🔄 إعادة المشهد
                   </button>
                   <button type="button" class="btn btn-primary btn-xxs vsp-bar-watch-answer-btn" id="${uid}-btn-bar-watch-answer" hidden>
                     شاهد الجواب بالمشهد ▶
                   </button>
                   <button type="button" class="btn btn-ghost btn-xxs" id="${uid}-btn-mute" title="كتم أو تشغيل الصوت">
                     ${state.muted ? "🔇 صامت" : "🔊 الصوت"}
                   </button>
                   ${
                     isPreview
                       ? `<button type="button" class="btn btn-secondary btn-xxs" id="${uid}-btn-prev-main">✂️ معاينة السؤال</button>
                          ${
                            cfg.hasRevealSegment
                              ? `<button type="button" class="btn btn-amber btn-xxs" id="${uid}-btn-prev-rev">🎬 معاينة الجواب</button>`
                              : ""
                          }`
                       : ""
                   }
                 </div>`
              : ""
          }
        </div>
      </div>
    `;

    const $ = (suffix) => containerEl.querySelector(`#${uid}-${suffix}`);
    const els = {
      shell: containerEl.querySelector(".vsp-shell"),
      viewport: containerEl.querySelector(".vsp-viewport"),
      mediaSlot: $("media"),
      shield: $("shield"),
      segBadge: $("seg-badge"),
      loading: $("loading"),
      startOverlay: $("start-overlay"),
      btnStart: $("btn-start"),
      endedOverlay: $("ended-overlay"),
      endedTitle: $("ended-title"),
      btnReplay: $("btn-replay"),
      btnWatchAnswer: $("btn-watch-answer"),
      btnRevealAnswer: $("btn-reveal-answer"),
      btnBarPlay: $("btn-bar-play"),
      btnBarPause: $("btn-bar-pause"),
      btnBarReplay: $("btn-bar-replay"),
      btnBarWatchAnswer: $("btn-bar-watch-answer"),
      btnMuteEnded: $("btn-mute-ended"),
      replayHint: $("replay-hint"),
      errorOverlay: $("error-overlay"),
      errorDesc: $("error-desc"),
      btnRetry: $("btn-retry"),
      btnFreeSwap: $("btn-free-swap"),
      progTrack: $("prog-track"),
      progFill: $("prog-fill"),
      progThumb: $("prog-thumb"),
      timeReadout: $("time"),
      btnMute: $("btn-mute"),
      btnPrevMain: $("btn-prev-main"),
      btnPrevRev: $("btn-prev-rev")
    };

    let videoEl = null;
    let ytPlayer = null;
    let ytReady = false;
    let ytFallbackMode = false;
    let ytFallbackStartMs = 0;
    let ytHasNativeEndCap = false;
    let pollIntervalId = null;
    let ytAutoplayCheckId = null;
    let ytGestureFallbackId = null;
    let ytInitTimeoutId = null;
    let mediaSessionRefreshId = null;
    let isPointerScrubbing = false;

    function isQuestionLocked() {
      return (
        !state.freeModeActive &&
        !state.answerRevealed &&
        state.segment === "main" &&
        cfg.questionEndTime !== null
      );
    }

    function getActiveClipBounds() {
      if (state.freeModeActive) {
        const end = state.duration > 0 ? state.duration : null;
        return { start: 0, end };
      }
      const start = Number(state.activeStart) || 0;
      if (isQuestionLocked()) {
        return { start, end: cfg.questionEndTime };
      }
      const end =
        state.activeEnd !== null && Number.isFinite(state.activeEnd)
          ? state.activeEnd
          : state.duration > start
            ? state.duration
            : null;
      return { start, end };
    }

    function clampTimeToActiveBounds(sec) {
      const raw = Number(sec);
      const { start, end } = getActiveClipBounds();
      if (!Number.isFinite(raw)) return start;
      let clamped = Math.max(start, raw);
      if (end !== null && Number.isFinite(end)) {
        clamped = Math.min(end, clamped);
      }
      return clamped;
    }

    function readRawEngineTime() {
      if (cfg.videoType === "mp4" && videoEl) {
        const cur = Number(videoEl.currentTime);
        return Number.isFinite(cur) ? cur : state.currentTime;
      }
      if (cfg.videoType === "youtube") {
        if (ytFallbackMode) {
          return state.activeStart + Math.max(0, (Date.now() - ytFallbackStartMs) / 1000);
        }
        if (ytPlayer && ytReady && typeof ytPlayer.getCurrentTime === "function") {
          try {
            const cur = Number(ytPlayer.getCurrentTime());
            if (Number.isFinite(cur)) return cur;
          } catch (_e) {}
        }
      }
      return state.currentTime;
    }

    function applyNeutralMediaSessionMetadata() {
      try {
        if (typeof navigator !== "undefined" && navigator.mediaSession) {
          if (typeof window.MediaMetadata === "function") {
            navigator.mediaSession.metadata = new window.MediaMetadata({
              title: "مشهد سؤال — تعليلة",
              artist: "التحدي الثقافي",
              album: "تعليلة"
            });
          }
          // منع تجاوز نقطة التوقف عبر أزرار التحكم بالوسائط في النظام
          if (typeof navigator.mediaSession.setActionHandler === "function") {
            const guardedSeek = (details) => {
              if (state.destroyed) return;
              const target =
                details && Number.isFinite(Number(details.seekTime))
                  ? Number(details.seekTime)
                  : readRawEngineTime();
              seekTo(target);
            };
            const guardedForward = (details) => {
              if (state.destroyed) return;
              const offset = details && Number.isFinite(Number(details.seekOffset)) ? Number(details.seekOffset) : 5;
              seekTo(readRawEngineTime() + offset);
            };
            try {
              navigator.mediaSession.setActionHandler("seekto", guardedSeek);
            } catch (_e) {}
            try {
              navigator.mediaSession.setActionHandler("seekforward", guardedForward);
            } catch (_e) {}
          }
        }
      } catch (_e) {}
    }

    function scheduleMediaSessionOverride() {
      applyNeutralMediaSessionMetadata();
      if (mediaSessionRefreshId) {
        clearTimeout(mediaSessionRefreshId);
      }
      mediaSessionRefreshId = setTimeout(() => {
        if (!state.destroyed) applyNeutralMediaSessionMetadata();
      }, 600);
    }

    function safeCall(fn, ...args) {
      if (typeof fn !== "function") return;
      try {
        return fn(...args);
      } catch (err) {
        console.warn("[VideoScenePlayer] callback error:", err);
      }
    }

    function stopPolling() {
      if (pollIntervalId) {
        clearInterval(pollIntervalId);
        pollIntervalId = null;
      }
      if (ytAutoplayCheckId) {
        clearTimeout(ytAutoplayCheckId);
        ytAutoplayCheckId = null;
      }
      if (ytGestureFallbackId) {
        clearTimeout(ytGestureFallbackId);
        ytGestureFallbackId = null;
      }
      if (ytInitTimeoutId) {
        clearTimeout(ytInitTimeoutId);
        ytInitTimeoutId = null;
      }
      if (mediaSessionRefreshId) {
        clearTimeout(mediaSessionRefreshId);
        mediaSessionRefreshId = null;
      }
    }

    function setOverlayVisible(el, visible) {
      if (!el) return;
      if (visible) {
        el.hidden = false;
        el.style.removeProperty("display");
        el.style.removeProperty("opacity");
        el.style.removeProperty("pointer-events");
        el.style.removeProperty("backdrop-filter");
        el.style.removeProperty("-webkit-backdrop-filter");
      } else {
        el.hidden = true;
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("opacity", "0", "important");
        el.style.setProperty("pointer-events", "none", "important");
        el.style.setProperty("backdrop-filter", "none", "important");
        el.style.setProperty("-webkit-backdrop-filter", "none", "important");
      }
    }

    function forceUnblurMedia() {
      const clearFilter = (node) => {
        if (!node || !node.style) return;
        node.style.setProperty("filter", "none", "important");
        node.style.setProperty("backdrop-filter", "none", "important");
        node.style.setProperty("-webkit-backdrop-filter", "none", "important");
      };
      clearFilter(containerEl);
      clearFilter(els.shell);
      clearFilter(els.viewport);
      clearFilter(els.mediaSlot);
      if (els.mediaSlot) {
        els.mediaSlot.querySelectorAll("iframe, video, .vsp-yt-host").forEach(clearFilter);
      }
      enforceYoutubeAntiSpoilerCrop();
    }

    function enforceYoutubeAntiSpoilerCrop() {
      if (cfg.videoType !== "youtube" || !els.mediaSlot) return;
      const iframes = els.mediaSlot.querySelectorAll("iframe");
      iframes.forEach((frame) => {
        frame.classList.add("vsp-yt-iframe-cropped");
        frame.setAttribute("tabindex", "-1");
        frame.style.setProperty("width", "100%", "important");
        frame.style.setProperty("height", "calc(100% + 130px)", "important");
        frame.style.setProperty("margin-top", "-65px", "important");
        frame.style.setProperty("pointer-events", "none", "important");
      });
    }

    function hidePlayOverlayImmediately() {
      setOverlayVisible(els.startOverlay, false);
      setOverlayVisible(els.loading, false);
      setOverlayVisible(els.endedOverlay, false);
      setOverlayVisible(els.errorOverlay, false);
      if (els.shell) {
        els.shell.classList.add("is-playing");
        els.shell.classList.remove("is-blurred", "is-paused", "is-awaiting-play", "is-ended");
      }
      if (els.viewport) {
        els.viewport.classList.add("is-playing");
        els.viewport.classList.remove("is-blurred", "is-paused", "is-awaiting-play", "is-ended");
      }
      forceUnblurMedia();
    }

    function updateMuteButtonsUI() {
      if (els.btnMute) {
        els.btnMute.textContent = state.muted ? "🔇 صامت" : "🔊 الصوت";
      }
      if (els.btnMuteEnded) {
        els.btnMuteEnded.textContent = state.muted ? "🔇" : "🔊";
      }
    }

    function canWatchAnswerScene() {
      return Boolean(!isTvMode && state.answerRevealed && cfg.hasRevealSegment && !state.freeModeActive);
    }

    function updateReplayUI() {
      if (isTvMode) return;
      const left = maxReplays === Infinity ? Infinity : Math.max(0, maxReplays - state.replaysUsed);
      const replayLabel =
        maxReplays === Infinity
          ? "🔄 إعادة المشهد"
          : left > 0
            ? `🔄 إعادة المشهد (${left}/${maxReplays})`
            : "🔄 انتهت الإعادات";
      const showWatchAnswer = canWatchAnswerScene();

      if (els.btnReplay) {
        els.btnReplay.disabled = !state.answerRevealed && left <= 0;
        els.btnReplay.textContent =
          state.segment === "reveal" ? "🔄 إعادة مشهد السؤال" : state.answerRevealed ? "🔄 إعادة المشهد" : replayLabel;
      }
      if (els.btnWatchAnswer) {
        els.btnWatchAnswer.hidden = !showWatchAnswer;
        els.btnWatchAnswer.textContent =
          state.segment === "reveal" ? "🔄 إعادة مشهد الجواب ▶" : "شاهد الجواب بالمشهد ▶";
      }
      if (els.btnRevealAnswer) {
        els.btnRevealAnswer.hidden = Boolean(state.answerRevealed || state.segment === "reveal");
      }
      if (els.btnBarPlay) {
        els.btnBarPlay.hidden = !(state.status === "awaiting-play" || state.status === "paused");
      }
      if (els.btnBarPause) {
        els.btnBarPause.hidden = state.status !== "playing";
      }
      if (els.btnBarReplay) {
        els.btnBarReplay.hidden = state.status !== "ended" || state.freeModeActive;
        els.btnBarReplay.disabled = !state.answerRevealed && left <= 0;
        els.btnBarReplay.textContent = state.answerRevealed ? "🔄 إعادة المشهد" : replayLabel;
      }
      if (els.btnBarWatchAnswer) {
        els.btnBarWatchAnswer.hidden = !showWatchAnswer;
        els.btnBarWatchAnswer.textContent =
          state.segment === "reveal" && state.status === "ended"
            ? "🔄 إعادة مشهد الجواب ▶"
            : "شاهد الجواب بالمشهد ▶";
      }
      if (els.replayHint) {
        if (state.segment === "reveal") {
          els.replayHint.textContent = "✅ انتهى مشهد الإجابة";
        } else if (state.answerRevealed && cfg.hasRevealSegment) {
          els.replayHint.textContent = "🔓 تم فك القفل — يمكنك مشاهدة الجواب بالمشهد الآن";
        } else if (maxReplays === Infinity) {
          els.replayHint.textContent = `${formatSeconds(cfg.startTime)} → ${
            cfg.questionEndTime !== null ? formatSeconds(cfg.questionEndTime) : "النهاية"
          }`;
        } else {
          els.replayHint.textContent = left > 0 ? `المتبقي ${left} إعادة` : "استُخدمت كل الإعادات";
        }
      }
    }

    function updateProgressUI(curSec) {
      const { start, end } = getActiveClipBounds();
      // قبل كشف الإجابة: نعرض مدة مقطع السؤال فقط (questionEndTime - startTime) لمنع كشف وجود تكملة!
      const effectiveEnd =
        end !== null && Number.isFinite(end) && end > start
          ? end
          : state.duration > start
            ? state.duration
            : start + 1;
      const span = Math.max(0.5, effectiveEnd - start);
      const rawCur = Number.isFinite(Number(curSec)) ? Number(curSec) : start;
      const elapsed = Math.min(span, Math.max(0, rawCur - start));
      const pct = Math.min(100, Math.max(0, (elapsed / span) * 100));

      if (els.progFill) els.progFill.style.width = `${pct.toFixed(1)}%`;
      if (els.progThumb) els.progThumb.style.left = `${pct.toFixed(1)}%`;
      if (els.progTrack) {
        els.progTrack.setAttribute("aria-valuenow", String(Math.round(pct)));
      }
      if (els.timeReadout) {
        const hasKnownTotal = end !== null || state.duration > 0;
        const totalLabel = hasKnownTotal ? formatSeconds(span) : "--:--";
        const curLabel = state.freeModeActive ? formatPreciseSeconds(elapsed) : formatSeconds(elapsed);
        els.timeReadout.textContent = `${curLabel} / ${totalLabel}`;
      }
      safeCall(options.onTimeUpdate, {
        currentTime: rawCur,
        elapsed,
        duration: state.freeModeActive ? state.duration : span,
        locked: isQuestionLocked(),
        segment: state.segment
      });
    }

    function syncOverlays() {
      const isPlaying = state.status === "playing";
      const isLoading = state.status === "loading";
      const isAwaiting = state.status === "awaiting-play";
      const isEnded = state.status === "ended";
      const isError = state.status === "error";

      if (isPlaying) {
        hidePlayOverlayImmediately();
      } else {
        setOverlayVisible(els.loading, isLoading);
        setOverlayVisible(els.startOverlay, isAwaiting);
        setOverlayVisible(els.endedOverlay, isEnded && !state.freeModeActive);
        setOverlayVisible(els.errorOverlay, isError);
        if (els.shell) {
          els.shell.classList.toggle("is-playing", false);
          els.shell.classList.toggle("is-awaiting-play", isAwaiting);
          els.shell.classList.toggle("is-ended", isEnded && !state.freeModeActive);
          els.shell.classList.toggle("is-paused", state.status === "paused");
          els.shell.classList.remove("is-blurred");
        }
        if (els.viewport) {
          els.viewport.classList.toggle("is-playing", false);
          els.viewport.classList.toggle("is-awaiting-play", isAwaiting);
          els.viewport.classList.toggle("is-ended", isEnded && !state.freeModeActive);
          els.viewport.classList.remove("is-blurred");
        }
        if (isEnded || state.status === "paused") {
          forceUnblurMedia();
        }
      }

      if (els.segBadge) {
        els.segBadge.hidden = state.segment !== "reveal";
        if (state.segment === "reveal") {
          els.segBadge.textContent = "🎬 مشهد الإجابة";
        }
      }
      if (els.endedTitle) {
        els.endedTitle.textContent =
          state.segment === "reveal"
            ? "✅ انتهى مشهد الإجابة"
            : state.answerRevealed
              ? "🔓 تم كشف الإجابة — شاهد التكملة بالمشهد"
              : "انتهى مقطع السؤال — ما إجابتك؟";
      }
      updateMuteButtonsUI();
      updateReplayUI();
    }

    function triggerError(message, { code = "", isYoutubeEmbedError = false } = {}) {
      if (state.destroyed) return;
      stopPolling();
      state.hasError = true;
      state.errorMessage = message || "تعذّر تحميل مقطع الفيديو.";
      state.status = "error";
      if (els.errorDesc) els.errorDesc.textContent = state.errorMessage;
      syncOverlays();
      if (typeof options.onError === "function") {
        options.onError({ code, message: state.errorMessage, isYoutubeEmbedError });
      }
    }

    function enforceHardStopAt(targetEndSec) {
      const stopAt = Number.isFinite(Number(targetEndSec)) ? Number(targetEndSec) : null;
      try {
        if (videoEl) {
          videoEl.pause();
          if (stopAt !== null && Number.isFinite(videoEl.currentTime) && videoEl.currentTime > stopAt) {
            videoEl.currentTime = stopAt;
          }
        }
        if (ytPlayer && typeof ytPlayer.pauseVideo === "function") {
          ytPlayer.pauseVideo();
          if (stopAt !== null && typeof ytPlayer.getCurrentTime === "function" && typeof ytPlayer.seekTo === "function") {
            const ytCur = Number(ytPlayer.getCurrentTime());
            if (Number.isFinite(ytCur) && ytCur > stopAt + 0.12) {
              ytPlayer.seekTo(stopAt, true);
              ytPlayer.pauseVideo();
            }
          }
        }
        if (ytFallbackMode && els.mediaSlot) {
          const fbIframe = els.mediaSlot.querySelector("iframe");
          if (fbIframe && fbIframe.contentWindow) {
            fbIframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', "*");
          }
        }
      } catch (_e) {}
    }

    function handleSegmentReachedEnd() {
      if (state.destroyed || state.status === "ended") return;
      stopPolling();
      const targetStop =
        state.activeEnd !== null && Number.isFinite(state.activeEnd)
          ? state.activeEnd
          : state.duration > 0
            ? state.duration
            : state.currentTime;
      enforceHardStopAt(targetStop);

      const seg = state.segment;
      const isFirstEnd = seg === "main" && !state.hasEndedOnce;
      if (seg === "main") {
        state.hasEndedOnce = true;
      }
      state.currentTime = targetStop;
      state.status = "ended";
      updateProgressUI(targetStop);
      syncOverlays();

      safeCall(options.onClipEnd, seg, {
        isFirstEnd,
        replaysUsed: state.replaysUsed,
        maxReplays
      });
    }

    function checkAndEnforceStopBoundary(curSec) {
      if (state.destroyed || state.freeModeActive) return false;
      const locked = isQuestionLocked();
      const stopCeiling = locked
        ? cfg.questionEndTime
        : state.activeEnd !== null && Number.isFinite(state.activeEnd)
          ? state.activeEnd
          : null;

      if (stopCeiling !== null && curSec >= stopCeiling - 0.05) {
        enforceHardStopAt(stopCeiling);
        handleSegmentReachedEnd();
        return true;
      }
      return false;
    }

    function startWatchLoop() {
      stopPolling();
      pollIntervalId = setInterval(() => {
        if (state.destroyed || state.status !== "playing") return;
        let cur = state.currentTime;
        if (cfg.videoType === "mp4" && videoEl) {
          cur = Number(videoEl.currentTime) || 0;
          if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
            state.duration = videoEl.duration;
          }
        } else if (cfg.videoType === "youtube" && ytFallbackMode) {
          cur = state.activeStart + Math.max(0, (Date.now() - ytFallbackStartMs) / 1000);
        } else if (cfg.videoType === "youtube" && ytPlayer && typeof ytPlayer.getCurrentTime === "function") {
          try {
            cur = Number(ytPlayer.getCurrentTime()) || 0;
            const d = Number(ytPlayer.getDuration && ytPlayer.getDuration());
            if (Number.isFinite(d) && d > 0) state.duration = d;
          } catch (_e) {}
        }

        if (checkAndEnforceStopBoundary(cur)) return;

        state.currentTime = cur;
        if (!isPointerScrubbing) {
          updateProgressUI(cur);
        }
      }, 60);
    }

    function applyMuteToEngine() {
      try {
        if (videoEl) {
          videoEl.muted = state.muted;
        }
        if (ytPlayer && ytReady) {
          if (state.muted && typeof ytPlayer.mute === "function") ytPlayer.mute();
          else if (!state.muted && typeof ytPlayer.unMute === "function") ytPlayer.unMute();
        }
      } catch (_e) {}
    }

    function setMuted(nextMuted) {
      state.muted = Boolean(nextMuted);
      applyMuteToEngine();
      updateMuteButtonsUI();
      if (typeof options.onMuteChange === "function") {
        options.onMuteChange(state.muted);
      }
    }

    function toggleMute() {
      setMuted(!state.muted);
    }

    function pause() {
      stopPolling();
      try {
        if (videoEl) videoEl.pause();
        if (ytPlayer && ytReady && typeof ytPlayer.pauseVideo === "function") ytPlayer.pauseVideo();
      } catch (_e) {}
      if (state.status === "playing") {
        state.status = "paused";
        syncOverlays();
      }
    }

    function seekTo(targetSeconds) {
      if (state.destroyed) return state.currentTime;
      const clamped = clampTimeToActiveBounds(targetSeconds);
      state.currentTime = clamped;

      try {
        if (cfg.videoType === "mp4" && videoEl) {
          videoEl.currentTime = clamped;
        } else if (cfg.videoType === "youtube" && ytPlayer && ytReady && typeof ytPlayer.seekTo === "function") {
          ytPlayer.seekTo(clamped, true);
        } else if (cfg.videoType === "youtube" && ytFallbackMode) {
          ytFallbackStartMs = Date.now() - Math.max(0, clamped - state.activeStart) * 1000;
        }
      } catch (_e) {}

      updateProgressUI(clamped);

      // إن كان السحب يلامس نقطة التوقف في الوضع المقفل نُبقي الفيديو متوقفاً عندها
      if (isQuestionLocked() && clamped >= cfg.questionEndTime - 0.05) {
        enforceHardStopAt(cfg.questionEndTime);
        if (state.status === "playing") {
          handleSegmentReachedEnd();
        }
      }
      return clamped;
    }

    function seekByTrackRatio(ratio) {
      const safeRatio = Math.min(1, Math.max(0, Number(ratio) || 0));
      const { start, end } = getActiveClipBounds();
      const effectiveEnd =
        end !== null && Number.isFinite(end) && end > start
          ? end
          : state.duration > start
            ? state.duration
            : start + 1;
      const target = start + safeRatio * (effectiveEnd - start);
      return seekTo(target);
    }

    function mountYoutubeAutoplayFallbackIframe() {
      if (state.destroyed || !cfg.videoId || !els.mediaSlot) return;
      try {
        if (ytPlayer && typeof ytPlayer.destroy === "function") {
          ytPlayer.destroy();
        }
      } catch (_e) {}
      ytPlayer = null;
      ytReady = false;
      ytFallbackMode = true;
      ytFallbackStartMs = Date.now();

      const params = new URLSearchParams({
        autoplay: "1",
        enablejsapi: "1",
        playsinline: "1",
        rel: "0",
        modestbranding: "1",
        iv_load_policy: "3",
        controls: "0",
        disablekb: "1",
        fs: "0",
        start: String(Math.max(0, Math.floor(state.activeStart || 0)))
      });
      if (state.activeEnd !== null && Number.isFinite(state.activeEnd)) {
        params.set("end", String(Math.ceil(state.activeEnd)));
      }
      if (state.muted) params.set("mute", "1");

      els.mediaSlot.innerHTML = `<iframe class="vsp-yt-fallback-iframe vsp-yt-iframe-cropped" tabindex="-1" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        cfg.videoId
      )}?${params.toString()}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="مشهد الفيديو"></iframe>`;
      enforceYoutubeAntiSpoilerCrop();
      state.status = "playing";
      hidePlayOverlayImmediately();
      forceUnblurMedia();
      scheduleMediaSessionOverride();
      startWatchLoop();
      safeCall(options.onReady, { videoType: "youtube", fallback: true });
      safeCall(options.onClipStart, state.segment);
    }

    async function playSegment(segment, { fromUserGesture = false } = {}) {
      if (state.destroyed) return;
      stopPolling();
      state.hasError = false;
      state.errorMessage = "";

      if (segment === "free") {
        state.freeModeActive = true;
        state.segment = "free";
        state.activeStart = 0;
        state.activeEnd = null;
      } else if (segment === "reveal" && cfg.hasRevealSegment && (state.answerRevealed || isPreview)) {
        state.freeModeActive = false;
        state.segment = "reveal";
        state.activeStart = cfg.answerStartTime !== null && cfg.answerStartTime !== undefined ? cfg.answerStartTime : cfg.questionEndTime;
        state.activeEnd = cfg.answerEndTime; // قد تكون null لتشغيل الفيديو حتى نهايته
      } else {
        state.freeModeActive = false;
        state.segment = "main";
        state.activeStart = cfg.startTime;
        state.activeEnd = cfg.questionEndTime;
      }

      const startSeek = state.segment === "free" ? Math.max(0, state.currentTime || cfg.startTime) : state.activeStart;
      state.currentTime = startSeek;
      updateProgressUI(startSeek);

      if (fromUserGesture) {
        state.status = "playing";
        hidePlayOverlayImmediately();
      }

      if (cfg.videoType === "mp4") {
        if (!videoEl) {
          triggerError("عنصر الفيديو غير متاح.");
          return;
        }
        applyMuteToEngine();
        try {
          if (videoEl.readyState >= 1) {
            videoEl.currentTime = startSeek;
          } else {
            await new Promise((resolve, reject) => {
              const onMeta = () => {
                videoEl.removeEventListener("loadedmetadata", onMeta);
                videoEl.removeEventListener("error", onErr);
                resolve();
              };
              const onErr = () => {
                videoEl.removeEventListener("loadedmetadata", onMeta);
                videoEl.removeEventListener("error", onErr);
                reject(new Error("video-load-error"));
              };
              videoEl.addEventListener("loadedmetadata", onMeta);
              videoEl.addEventListener("error", onErr);
            });
            if (state.destroyed) return;
            videoEl.currentTime = startSeek;
          }
          if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
            state.duration = videoEl.duration;
          }
          const playPromise = videoEl.play();
          if (playPromise && typeof playPromise.then === "function") {
            await playPromise;
          }
          if (state.destroyed) return;
          state.status = "playing";
          syncOverlays();
          scheduleMediaSessionOverride();
          startWatchLoop();
          safeCall(options.onClipStart, state.segment);
        } catch (err) {
          if (state.destroyed) return;
          const name = String((err && err.name) || "");
          if (name === "NotAllowedError" && !fromUserGesture) {
            state.status = "awaiting-play";
            syncOverlays();
          } else if (String((err && err.message) || "") === "video-load-error" || (videoEl && videoEl.error)) {
            triggerError("تعذّر تحميل ملف الفيديو (الرابط تالف أو الصيغة غير مدعومة).");
          } else {
            state.status = "awaiting-play";
            syncOverlays();
          }
        }
        return;
      }

      // YouTube IFrame Player API
      if (ytFallbackMode) {
        mountYoutubeAutoplayFallbackIframe();
        return;
      }

      if (!ytPlayer || !ytReady) {
        if (fromUserGesture && cfg.videoId) {
          mountYoutubeAutoplayFallbackIframe();
        } else {
          state.status = "loading";
          syncOverlays();
        }
        return;
      }
      try {
        applyMuteToEngine();
        // عند الانتقال لمشهد الجواب (أو الوضع الحر) وكان للمشغّل حد end مدمج من المرحلة 1، نعيد تحميله بالحد الجديد لفك القفل كلياً
        const needsReloadToUnlock =
          (state.segment === "reveal" || state.segment === "free") &&
          ytHasNativeEndCap &&
          typeof ytPlayer.loadVideoById === "function";

        if (needsReloadToUnlock) {
          const loadOpts = {
            videoId: cfg.videoId,
            startSeconds: Math.max(0, startSeek)
          };
          if (state.activeEnd !== null && Number.isFinite(state.activeEnd)) {
            loadOpts.endSeconds = Math.ceil(state.activeEnd);
            ytHasNativeEndCap = true;
          } else {
            ytHasNativeEndCap = false;
          }
          ytPlayer.loadVideoById(loadOpts);
        } else {
          if (typeof ytPlayer.seekTo === "function") {
            ytPlayer.seekTo(startSeek, true);
          }
          if (typeof ytPlayer.playVideo === "function") {
            ytPlayer.playVideo();
          }
        }

        state.status = "playing";
        hidePlayOverlayImmediately();
        syncOverlays();
        scheduleMediaSessionOverride();
        startWatchLoop();
        safeCall(options.onClipStart, state.segment);

        if (fromUserGesture) {
          ytGestureFallbackId = setTimeout(() => {
            if (state.destroyed || state.status !== "playing" || ytFallbackMode) return;
            try {
              const ytSt = ytPlayer && typeof ytPlayer.getPlayerState === "function" ? ytPlayer.getPlayerState() : -1;
              if (ytSt !== 1 && ytSt !== 3) {
                mountYoutubeAutoplayFallbackIframe();
              }
            } catch (_e) {}
          }, 1500);
        } else {
          ytAutoplayCheckId = setTimeout(() => {
            if (state.destroyed || state.status !== "playing") return;
            try {
              const ytSt = ytPlayer && typeof ytPlayer.getPlayerState === "function" ? ytPlayer.getPlayerState() : -1;
              if (ytSt !== 1 && ytSt !== 3) {
                stopPolling();
                state.status = "awaiting-play";
                syncOverlays();
              }
            } catch (_e) {}
          }, 2200);
        }
      } catch (_err) {
        if (fromUserGesture && cfg.videoId) {
          mountYoutubeAutoplayFallbackIframe();
        } else {
          state.status = "awaiting-play";
          syncOverlays();
        }
      }
    }

    function playMain({ isReplay = false, fromUserGesture = false } = {}) {
      if (isReplay && !state.answerRevealed) {
        if (maxReplays !== Infinity && state.replaysUsed >= maxReplays) return false;
        state.replaysUsed++;
        safeCall(options.onReplay, state.replaysUsed, maxReplays);
      }
      playSegment("main", { fromUserGesture });
      return true;
    }

    function replay({ fromUserGesture = true } = {}) {
      return playMain({ isReplay: true, fromUserGesture });
    }

    function playReveal({ fromUserGesture = true } = {}) {
      if (!cfg.hasRevealSegment) return false;
      if (!state.answerRevealed && !isPreview) return false;
      playSegment("reveal", { fromUserGesture });
      return true;
    }

    function play({ fromUserGesture = true } = {}) {
      if (state.freeModeActive) {
        playSegment("free", { fromUserGesture });
        return true;
      }
      if (state.status === "paused") {
        // متابعة التشغيل من اللحظة الحالية (مع احترام القفل)
        if (isQuestionLocked() && state.currentTime >= cfg.questionEndTime - 0.05) {
          return playMain({ isReplay: true, fromUserGesture });
        }
        try {
          if (cfg.videoType === "mp4" && videoEl) {
            videoEl.play();
          } else if (cfg.videoType === "youtube" && ytPlayer && ytReady && typeof ytPlayer.playVideo === "function") {
            ytPlayer.playVideo();
          }
          state.status = "playing";
          hidePlayOverlayImmediately();
          syncOverlays();
          startWatchLoop();
          return true;
        } catch (_e) {}
      }
      playSegment(state.segment, { fromUserGesture });
      return true;
    }

    function initEngine() {
      stopPolling();
      state.hasError = false;
      state.errorMessage = "";
      state.status = "loading";
      updateProgressUI(state.activeStart);
      syncOverlays();

      if (cfg.videoType === "mp4") {
        if (!cfg.videoUrl) {
          triggerError("لا يوجد رابط فيديو (videoUrl) محدّد لهذا السؤال.");
          return;
        }
        els.mediaSlot.innerHTML = "";
        videoEl = document.createElement("video");
        videoEl.className = "vsp-video-el";
        videoEl.playsInline = true;
        videoEl.setAttribute("playsinline", "");
        videoEl.setAttribute("webkit-playsinline", "");
        videoEl.setAttribute("controlsList", "nodownload noplaybackrate noremoteplayback");
        videoEl.disablePictureInPicture = true;
        videoEl.preload = "auto";
        videoEl.muted = state.muted;
        videoEl.controls = false;
        videoEl.addEventListener("contextmenu", (e) => e.preventDefault());

        // حارس منع السحب لما بعد questionEndTime (Zero-Leak Seek Clamp)
        videoEl.addEventListener("seeking", () => {
          if (state.destroyed || state.freeModeActive) return;
          const cur = Number(videoEl.currentTime);
          if (!Number.isFinite(cur)) return;
          const clamped = clampTimeToActiveBounds(cur);
          if (Math.abs(cur - clamped) > 0.04) {
            try {
              videoEl.currentTime = clamped;
            } catch (_e) {}
          }
          if (isQuestionLocked() && clamped >= cfg.questionEndTime - 0.05) {
            videoEl.pause();
            state.currentTime = cfg.questionEndTime;
            updateProgressUI(cfg.questionEndTime);
            handleSegmentReachedEnd();
          }
        });

        videoEl.addEventListener("play", () => {
          if (state.destroyed || state.freeModeActive) return;
          const cur = Number(videoEl.currentTime) || 0;
          if (isQuestionLocked() && cur >= cfg.questionEndTime - 0.05) {
            videoEl.pause();
            try {
              videoEl.currentTime = cfg.questionEndTime;
            } catch (_e) {}
            handleSegmentReachedEnd();
          }
        });

        videoEl.addEventListener("timeupdate", () => {
          if (state.destroyed || state.status !== "playing") return;
          const cur = Number(videoEl.currentTime) || 0;
          if (checkAndEnforceStopBoundary(cur)) return;
          state.currentTime = cur;
          if (!isPointerScrubbing) {
            updateProgressUI(cur);
          }
        });

        videoEl.addEventListener("ended", () => {
          if (state.destroyed) return;
          handleSegmentReachedEnd();
        });

        videoEl.addEventListener("error", () => {
          if (state.destroyed) return;
          triggerError("تعذّر تحميل ملف الفيديو (الرابط تالف أو غير متاح حالياً).");
        });

        videoEl.addEventListener("loadedmetadata", () => {
          if (state.destroyed) return;
          if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
            state.duration = videoEl.duration;
          }
          try {
            videoEl.currentTime = state.freeModeActive ? cfg.startTime : state.activeStart;
          } catch (_e) {}
          updateProgressUI(state.freeModeActive ? cfg.startTime : state.activeStart);
        });

        let firedReady = false;
        videoEl.addEventListener("canplay", () => {
          if (state.destroyed || firedReady) return;
          firedReady = true;
          safeCall(options.onReady, { videoType: "mp4" });
        });

        videoEl.addEventListener("playing", () => {
          if (state.destroyed) return;
          if (!firedReady) {
            firedReady = true;
            safeCall(options.onReady, { videoType: "mp4" });
          }
        });

        els.mediaSlot.appendChild(videoEl);
        videoEl.src = cfg.videoUrl;
        videoEl.load();

        if (autoplay) {
          playSegment(state.freeModeActive ? "free" : "main", { fromUserGesture: false });
        } else {
          state.status = "awaiting-play";
          syncOverlays();
        }
        return;
      }

      // YouTube Engine
      if (!cfg.videoId) {
        triggerError("معرّف فيديو يوتيوب (videoId) مفقود أو غير صالح.");
        return;
      }

      els.mediaSlot.innerHTML = `<div id="${uid}-yt-host" class="vsp-yt-host"></div>`;
      ytReady = false;
      ytHasNativeEndCap = false;

      ytInitTimeoutId = setTimeout(() => {
        if (!state.destroyed && !ytReady) {
          triggerError("انتهت مهلة تحميل مقطع اليوتيوب — تحقّق من الاتصال أو بدّل السؤال مجاناً.", {
            code: "timeout",
            isYoutubeEmbedError: true
          });
        }
      }, 12000);

      ensureYouTubeIframeAPI()
        .then((YT) => {
          if (state.destroyed) return;
          const origin =
            typeof window !== "undefined" &&
            window.location &&
            /^https?:/i.test(window.location.origin)
              ? window.location.origin
              : undefined;

          const playerVars = {
            autoplay: autoplay ? 1 : 0,
            enablejsapi: 1,
            controls: 0,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            disablekb: 1,
            fs: 0,
            playsinline: 1
          };
          if (cfg.startTime > 0 && !state.freeModeActive) {
            playerVars.start = Math.floor(cfg.startTime);
          }
          // طبقة حماية مزدوجة في المرحلة 1: نضع end كحد أمان في مشغّل يوتيوب نفسه مع المراقبة الدقيقة كل 60ms
          if (!state.freeModeActive && !state.answerRevealed && cfg.questionEndTime !== null) {
            playerVars.end = Math.ceil(cfg.questionEndTime);
            ytHasNativeEndCap = true;
          }
          if (state.muted) playerVars.mute = 1;
          if (origin) playerVars.origin = origin;

          let ytReadySignaled = false;
          ytPlayer = new YT.Player(`${uid}-yt-host`, {
            host: "https://www.youtube-nocookie.com",
            videoId: cfg.videoId,
            width: "100%",
            height: "100%",
            playerVars,
            events: {
              onReady: () => {
                if (state.destroyed) return;
                clearTimeout(ytInitTimeoutId);
                ytReady = true;
                enforceYoutubeAntiSpoilerCrop();
                try {
                  const d = Number(ytPlayer.getDuration && ytPlayer.getDuration());
                  if (Number.isFinite(d) && d > 0) state.duration = d;
                } catch (_e) {}
                applyMuteToEngine();
                updateProgressUI(state.freeModeActive ? cfg.startTime : state.activeStart);
                if (autoplay) {
                  playSegment(state.freeModeActive ? "free" : "main", { fromUserGesture: false });
                } else {
                  state.status = "awaiting-play";
                  syncOverlays();
                }
              },
              onStateChange: (ev) => {
                if (state.destroyed || !ev) return;
                // YT.PlayerState.PLAYING === 1
                if (ev.data === 1) {
                  if (ytAutoplayCheckId) {
                    clearTimeout(ytAutoplayCheckId);
                    ytAutoplayCheckId = null;
                  }
                  if (ytGestureFallbackId) {
                    clearTimeout(ytGestureFallbackId);
                    ytGestureFallbackId = null;
                  }
                  // فحص فوري لمنع أي تسرب لحظي عند استئناف التشغيل
                  try {
                    const curNow = Number(ytPlayer.getCurrentTime && ytPlayer.getCurrentTime());
                    if (Number.isFinite(curNow) && checkAndEnforceStopBoundary(curNow)) {
                      return;
                    }
                  } catch (_e) {}

                  state.status = "playing";
                  hidePlayOverlayImmediately();
                  forceUnblurMedia();
                  scheduleMediaSessionOverride();
                  if (!ytReadySignaled) {
                    ytReadySignaled = true;
                    safeCall(options.onReady, { videoType: "youtube" });
                  }
                  if (!pollIntervalId) startWatchLoop();
                  return;
                }
                // YT.PlayerState.BUFFERING === 3
                if (ev.data === 3 && state.status === "playing") {
                  hidePlayOverlayImmediately();
                  forceUnblurMedia();
                  return;
                }
                // YT.PlayerState.PAUSED === 2
                if (ev.data === 2) {
                  enforceYoutubeAntiSpoilerCrop();
                }
                // YT.PlayerState.ENDED === 0
                if (ev.data === 0 && state.status !== "ended") {
                  handleSegmentReachedEnd();
                }
              },
              onError: (ev) => {
                if (state.destroyed) return;
                const code = ev ? ev.data : "";
                triggerError(formatYouTubeError(code), {
                  code,
                  isYoutubeEmbedError: code === 101 || code === 150 || code === 100
                });
              }
            }
          });
          enforceYoutubeAntiSpoilerCrop();
        })
        .catch((err) => {
          if (state.destroyed) return;
          triggerError((err && err.message) || "تعذّر تحميل مشغّل يوتيوب.", {
            code: "api_load_error",
            isYoutubeEmbedError: true
          });
        });
    }

    // ربط شريط التقدم التفاعلي مع القفل التلقائي (Zero-Leak Seek Bar)
    if (els.progTrack && !isTvMode) {
      const computeRatioFromClientX = (clientX) => {
        const rect = els.progTrack.getBoundingClientRect();
        if (!rect || rect.width <= 0) return 0;
        return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      };

      const onPointerSeek = (e) => {
        if (state.destroyed) return;
        const ratio = computeRatioFromClientX(e.clientX);
        seekByTrackRatio(ratio);
      };

      els.progTrack.addEventListener("pointerdown", (e) => {
        if (state.destroyed) return;
        isPointerScrubbing = true;
        try {
          els.progTrack.setPointerCapture(e.pointerId);
        } catch (_err) {}
        onPointerSeek(e);
      });
      els.progTrack.addEventListener("pointermove", (e) => {
        if (!isPointerScrubbing || state.destroyed) return;
        onPointerSeek(e);
      });
      const endScrub = (e) => {
        if (!isPointerScrubbing) return;
        isPointerScrubbing = false;
        try {
          if (e && e.pointerId !== undefined) els.progTrack.releasePointerCapture(e.pointerId);
        } catch (_err) {}
      };
      els.progTrack.addEventListener("pointerup", endScrub);
      els.progTrack.addEventListener("pointercancel", endScrub);
      els.progTrack.addEventListener("keydown", (e) => {
        if (state.destroyed) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          seekTo(readRawEngineTime() + 2);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          seekTo(readRawEngineTime() - 2);
        }
      });
    }

    // ربط الأحداث
    els.shield?.addEventListener("contextmenu", (e) => e.preventDefault());
    els.shield?.addEventListener("click", (e) => {
      if (state.freeModeActive) {
        e.preventDefault();
        if (state.status === "playing") pause();
        else play({ fromUserGesture: true });
        return;
      }
      if (state.status === "playing") {
        e.preventDefault();
        hidePlayOverlayImmediately();
      }
    });
    const handleStartTap = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      hidePlayOverlayImmediately();
      play({ fromUserGesture: true });
    };
    els.btnStart?.addEventListener("click", handleStartTap);
    els.btnBarPlay?.addEventListener("click", handleStartTap);
    els.btnBarPause?.addEventListener("click", (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      pause();
    });
    els.startOverlay?.addEventListener("click", handleStartTap);

    const handleReplayTap = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      hidePlayOverlayImmediately();
      replay({ fromUserGesture: true });
    };
    els.btnReplay?.addEventListener("click", handleReplayTap);
    els.btnBarReplay?.addEventListener("click", handleReplayTap);

    const handleWatchAnswerTap = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      hidePlayOverlayImmediately();
      playReveal({ fromUserGesture: true });
    };
    els.btnWatchAnswer?.addEventListener("click", handleWatchAnswerTap);
    els.btnBarWatchAnswer?.addEventListener("click", handleWatchAnswerTap);

    els.btnRevealAnswer?.addEventListener("click", (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (typeof options.onRevealAnswerClick === "function") {
        setAnswerRevealed(true);
        options.onRevealAnswerClick();
      }
    });
    els.btnMute?.addEventListener("click", toggleMute);
    els.btnMuteEnded?.addEventListener("click", toggleMute);
    els.btnRetry?.addEventListener("click", () => {
      ytFallbackMode = false;
      initEngine();
    });
    els.btnFreeSwap?.addEventListener("click", () => {
      if (typeof options.onFreeSwapClick === "function") {
        options.onFreeSwapClick();
      }
    });
    els.btnPrevMain?.addEventListener("click", () => {
      playSegment("main", { fromUserGesture: true });
    });
    els.btnPrevRev?.addEventListener("click", () => {
      playReveal({ fromUserGesture: true });
    });

    initEngine();

    function destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      stopPolling();
      try {
        if (videoEl) {
          videoEl.pause();
          videoEl.removeAttribute("src");
          videoEl.load();
          videoEl = null;
        }
      } catch (_e) {}
      try {
        if (ytPlayer && typeof ytPlayer.destroy === "function") {
          ytPlayer.destroy();
        }
        ytPlayer = null;
      } catch (_e) {}
      if (containerEl) containerEl.innerHTML = "";
    }

    function setAnswerRevealed(revealed) {
      state.answerRevealed = Boolean(revealed);
      syncOverlays();
      updateProgressUI(readRawEngineTime());
    }

    return {
      config: cfg,
      play,
      playMain,
      replay,
      playReveal,
      pause,
      seekTo,
      getCurrentTime: () => readRawEngineTime(),
      getDuration: () => {
        if (isQuestionLocked()) {
          return Math.max(0, cfg.questionEndTime - cfg.startTime);
        }
        return state.duration;
      },
      isLocked: () => isQuestionLocked(),
      setMuted,
      toggleMute,
      setAnswerRevealed,
      getState: () => ({ ...state, maxReplays, locked: isQuestionLocked() }),
      destroy
    };
  }

  window.AlMaidanVideoScenePlayer = {
    DEFAULT_MAX_REPLAYS,
    extractYouTubeId,
    resolveVideoConfig,
    formatSeconds,
    formatPreciseSeconds,
    preconnectYouTube,
    preloadYouTubeAPI: ensureYouTubeIframeAPI,
    mount
  };
})();
