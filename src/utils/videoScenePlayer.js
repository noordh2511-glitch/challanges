/**
 * محرك مشغّل مشاهد الفيديو التفاعلي لمنصة «تعليلة / ميدان» (AlMaidanVideoScenePlayer)
 * - يدعم مصدرين بسلاسة:
 *   1) videoType: "mp4"     -> عنصر <video playsinline> بدون أدوات تحميل أو شريط تقدم أصلي، مع قص دقيق عبر currentTime و timeupdate
 *   2) videoType: "youtube" -> YouTube IFrame Player API مع إخفاء العنوان والاقتراحات وطبقة شفافة تمنع النقر وكشف الإجابة
 * - يدعم وضعي اللعب:
 *   • complete-scene (🎬 أكمل المشهد) مع زر «تشغيل تكملة المشهد» من endTime إلى revealEndTime
 *   • scene-question (🎥 سؤال على المشهد)
 * - يدعم: حد أقصى لمحاولات الإعادة (افتراضياً محاولتان)، كتم/تشغيل الصوت، حماية Autoplay،
 *   ومعالجة أخطاء التحميل/التضمين (بما فيها YouTube Error 101/150) مع زر «تبديل السؤال مجاناً».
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

    const parsedStart = Number(src.startTime);
    const startTime = Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 0;

    const parsedEnd = Number(src.endTime);
    const endTime =
      src.endTime !== undefined &&
      src.endTime !== null &&
      src.endTime !== "" &&
      Number.isFinite(parsedEnd) &&
      parsedEnd > startTime
        ? parsedEnd
        : null;

    const parsedRev = Number(src.revealEndTime);
    const revealEndTime =
      src.revealEndTime !== undefined &&
      src.revealEndTime !== null &&
      src.revealEndTime !== "" &&
      Number.isFinite(parsedRev) &&
      endTime !== null &&
      parsedRev > endTime
        ? parsedRev
        : null;

    const hasRevealSegment = Boolean(videoMode === "complete-scene" && endTime !== null && revealEndTime !== null);

    return {
      videoType,
      videoUrl: rawUrl,
      videoId: extractedId,
      videoMode,
      startTime,
      endTime,
      revealEndTime,
      hasRevealSegment,
      badgeIcon: videoMode === "complete-scene" ? "🎬" : "🎥",
      badgeLabel: videoMode === "complete-scene" ? "أكمل المشهد" : "سؤال على المشهد"
    };
  }

  function ensureYouTubeIframeAPI() {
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
        // تحقق دوري إن كان السكربت محمّلاً مسبقاً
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
   * تركيب مشغّل فيديو مشهدي داخل أي حاوية (شاشة اللعب / شاشة TV / معاينة القص في لوحة الإدارة)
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
    const isTvMode = Boolean(options.isTvMode);
    const autoplay = options.autoplay !== false;

    const state = {
      destroyed: false,
      status: "loading", // "loading" | "awaiting-play" | "playing" | "paused" | "ended" | "error"
      segment: "main", // "main" | "reveal"
      muted: Boolean(options.muted),
      replaysUsed: 0,
      hasEndedOnce: false,
      hasError: false,
      errorMessage: "",
      currentTime: cfg.startTime,
      duration: 0,
      activeStart: cfg.startTime,
      activeEnd: cfg.endTime
    };

    const uid = `vsp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    containerEl.innerHTML = `
      <div class="vsp-shell${isTvMode ? " is-tv-mode" : ""}${isPreview ? " is-preview-mode" : ""}" data-vsp-id="${uid}">
        <div class="vsp-viewport">
          <div class="vsp-media-slot" id="${uid}-media"></div>
          <div class="vsp-click-shield" id="${uid}-shield" aria-hidden="true"></div>

          <div class="vsp-top-badges">
            <span class="vsp-mode-badge ${cfg.videoMode === "complete-scene" ? "is-complete" : "is-question"}">
              ${cfg.badgeIcon} ${cfg.badgeLabel}
            </span>
            <span class="vsp-segment-badge" id="${uid}-seg-badge" hidden>🎬 تكملة المشهد</span>
          </div>

          <div class="vsp-loading-overlay" id="${uid}-loading" aria-live="polite">
            <span class="visual-loading-spinner" aria-hidden="true"></span>
            <span class="vsp-loading-text">جاري تجهيز المشهد...</span>
          </div>

          <div class="vsp-start-overlay" id="${uid}-start-overlay" hidden>
            <button type="button" class="btn btn-primary btn-lg vsp-big-play-btn" id="${uid}-btn-start">
              ▶️ تشغيل المشهد
            </button>
          </div>

          <div class="vsp-ended-overlay" id="${uid}-ended-overlay" hidden>
            <div class="vsp-ended-card">
              <div class="vsp-ended-icon" aria-hidden="true">${cfg.videoMode === "complete-scene" ? "🎬" : "🎥"}</div>
              <div class="vsp-ended-title" id="${uid}-ended-title">
                ${cfg.videoMode === "complete-scene" ? "توقّف المشهد — ما التكملة؟" : "انتهى المقطع — حان وقت الإجابة!"}
              </div>
              ${
                !isTvMode
                  ? `<div class="vsp-ended-actions">
                       <button type="button" class="btn btn-amber btn-sm vsp-replay-btn" id="${uid}-btn-replay">
                         🔄 إعادة تشغيل المقطع
                       </button>
                       <button type="button" class="btn btn-secondary btn-sm vsp-mute-overlay-btn" id="${uid}-btn-mute-ended">
                         ${state.muted ? "🔇 تشغيل الصوت" : "🔊 كتم الصوت"}
                       </button>
                     </div>
                     <div class="vsp-replay-hint" id="${uid}-replay-hint"></div>`
                  : `<div class="vsp-replay-hint" id="${uid}-replay-hint">⏱️ بدأ العدّ التنازلي للإجابة</div>`
              }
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
            <div class="vsp-progress-track">
              <div class="vsp-progress-fill" id="${uid}-prog-fill" style="width:0%"></div>
            </div>
            <span class="vsp-time-readout" id="${uid}-time">0:00 / 0:00</span>
          </div>
          ${
            !isTvMode
              ? `<div class="vsp-bar-actions">
                   <button type="button" class="btn btn-ghost btn-xxs" id="${uid}-btn-mute" title="كتم أو تشغيل الصوت">
                     ${state.muted ? "🔇 صامت" : "🔊 الصوت"}
                   </button>
                   ${
                     isPreview
                       ? `<button type="button" class="btn btn-secondary btn-xxs" id="${uid}-btn-prev-main">✂️ معاينة المشهد</button>
                          ${
                            cfg.hasRevealSegment
                              ? `<button type="button" class="btn btn-amber btn-xxs" id="${uid}-btn-prev-rev">🎬 معاينة التكملة</button>`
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
      mediaSlot: $("media"),
      shield: $("shield"),
      segBadge: $("seg-badge"),
      loading: $("loading"),
      startOverlay: $("start-overlay"),
      btnStart: $("btn-start"),
      endedOverlay: $("ended-overlay"),
      endedTitle: $("ended-title"),
      btnReplay: $("btn-replay"),
      btnMuteEnded: $("btn-mute-ended"),
      replayHint: $("replay-hint"),
      errorOverlay: $("error-overlay"),
      errorDesc: $("error-desc"),
      btnRetry: $("btn-retry"),
      btnFreeSwap: $("btn-free-swap"),
      progFill: $("prog-fill"),
      timeReadout: $("time"),
      btnMute: $("btn-mute"),
      btnPrevMain: $("btn-prev-main"),
      btnPrevRev: $("btn-prev-rev")
    };

    let videoEl = null;
    let ytPlayer = null;
    let ytReady = false;
    let pollIntervalId = null;
    let ytAutoplayCheckId = null;
    let ytInitTimeoutId = null;

    function stopPolling() {
      if (pollIntervalId) {
        clearInterval(pollIntervalId);
        pollIntervalId = null;
      }
      if (ytAutoplayCheckId) {
        clearTimeout(ytAutoplayCheckId);
        ytAutoplayCheckId = null;
      }
      if (ytInitTimeoutId) {
        clearTimeout(ytInitTimeoutId);
        ytInitTimeoutId = null;
      }
    }

    function updateMuteButtonsUI() {
      if (els.btnMute) {
        els.btnMute.textContent = state.muted ? "🔇 صامت" : "🔊 الصوت";
      }
      if (els.btnMuteEnded) {
        els.btnMuteEnded.textContent = state.muted ? "🔇 تشغيل الصوت" : "🔊 كتم الصوت";
      }
    }

    function updateReplayUI() {
      if (isTvMode) return;
      if (els.btnReplay) {
        if (maxReplays === Infinity) {
          els.btnReplay.disabled = false;
          els.btnReplay.textContent = "🔄 إعادة تشغيل المقطع";
        } else {
          const left = Math.max(0, maxReplays - state.replaysUsed);
          els.btnReplay.disabled = left <= 0;
          els.btnReplay.textContent =
            left > 0
              ? `🔄 إعادة تشغيل المقطع (متبقي ${left}/${maxReplays})`
              : "🔄 انتهت محاولات الإعادة";
        }
      }
      if (els.replayHint) {
        if (state.segment === "reveal") {
          els.replayHint.textContent = "🎬 انتهت تكملة المشهد";
        } else if (maxReplays === Infinity) {
          els.replayHint.textContent = `القصّ: ${formatSeconds(cfg.startTime)} → ${
            cfg.endTime !== null ? formatSeconds(cfg.endTime) : "النهاية"
          }`;
        } else {
          const left = Math.max(0, maxReplays - state.replaysUsed);
          els.replayHint.textContent =
            left > 0
              ? `يمكن إعادة المشهد حتى ${maxReplays} مرات (المتبقي ${left})`
              : "تم استخدام جميع محاولات الإعادة المتاحة";
        }
      }
    }

    function updateProgressUI(curSec) {
      const start = Number(state.activeStart) || 0;
      const effectiveEnd =
        state.activeEnd !== null && Number.isFinite(state.activeEnd)
          ? state.activeEnd
          : state.duration > start
            ? state.duration
            : start + 1;
      const span = Math.max(0.5, effectiveEnd - start);
      const elapsed = Math.min(span, Math.max(0, (Number(curSec) || start) - start));
      const pct = Math.min(100, Math.max(0, (elapsed / span) * 100));
      if (els.progFill) els.progFill.style.width = `${pct.toFixed(1)}%`;
      if (els.timeReadout) {
        const totalLabel =
          state.activeEnd !== null || state.duration > 0 ? formatSeconds(span) : "--:--";
        els.timeReadout.textContent = `${formatSeconds(elapsed)} / ${totalLabel}`;
      }
    }

    function syncOverlays() {
      if (els.loading) els.loading.hidden = state.status !== "loading";
      if (els.startOverlay) els.startOverlay.hidden = state.status !== "awaiting-play";
      if (els.endedOverlay) els.endedOverlay.hidden = state.status !== "ended";
      if (els.errorOverlay) els.errorOverlay.hidden = state.status !== "error";
      if (els.segBadge) els.segBadge.hidden = state.segment !== "reveal";
      if (els.endedTitle) {
        els.endedTitle.textContent =
          state.segment === "reveal"
            ? "🎬 انتهت تكملة المشهد"
            : cfg.videoMode === "complete-scene"
              ? "توقّف المشهد — ما التكملة؟"
              : "انتهى المقطع — حان وقت الإجابة!";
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

    function handleSegmentReachedEnd() {
      if (state.destroyed || state.status === "ended") return;
      stopPolling();
      try {
        if (videoEl) videoEl.pause();
        if (ytPlayer && typeof ytPlayer.pauseVideo === "function") ytPlayer.pauseVideo();
      } catch (_e) {}

      const seg = state.segment;
      const isFirstEnd = seg === "main" && !state.hasEndedOnce;
      if (seg === "main") {
        state.hasEndedOnce = true;
      }
      state.status = "ended";
      updateProgressUI(state.activeEnd !== null ? state.activeEnd : state.duration);
      syncOverlays();

      if (typeof options.onClipEnd === "function") {
        options.onClipEnd(seg, {
          isFirstEnd,
          replaysUsed: state.replaysUsed,
          maxReplays
        });
      }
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
        } else if (cfg.videoType === "youtube" && ytPlayer && typeof ytPlayer.getCurrentTime === "function") {
          try {
            cur = Number(ytPlayer.getCurrentTime()) || 0;
            const d = Number(ytPlayer.getDuration && ytPlayer.getDuration());
            if (Number.isFinite(d) && d > 0) state.duration = d;
          } catch (_e) {}
        }
        state.currentTime = cur;
        updateProgressUI(cur);

        if (state.activeEnd !== null && cur >= state.activeEnd - 0.08) {
          handleSegmentReachedEnd();
        }
      }, 90);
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

    async function playSegment(segment, { fromUserGesture = false } = {}) {
      if (state.destroyed) return;
      state.hasError = false;
      state.errorMessage = "";
      state.segment = segment === "reveal" ? "reveal" : "main";

      if (state.segment === "reveal" && cfg.hasRevealSegment) {
        state.activeStart = cfg.endTime;
        state.activeEnd = cfg.revealEndTime;
      } else {
        state.segment = "main";
        state.activeStart = cfg.startTime;
        state.activeEnd = cfg.endTime;
      }

      updateProgressUI(state.activeStart);

      if (cfg.videoType === "mp4") {
        if (!videoEl) {
          triggerError("عنصر الفيديو غير متاح.");
          return;
        }
        applyMuteToEngine();
        try {
          if (videoEl.readyState >= 1) {
            videoEl.currentTime = state.activeStart;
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
            videoEl.currentTime = state.activeStart;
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
          startWatchLoop();
          if (typeof options.onClipStart === "function") {
            options.onClipStart(state.segment);
          }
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
      if (!ytPlayer || !ytReady) {
        state.status = "loading";
        syncOverlays();
        return;
      }
      try {
        applyMuteToEngine();
        if (typeof ytPlayer.seekTo === "function") {
          ytPlayer.seekTo(state.activeStart, true);
        }
        if (typeof ytPlayer.playVideo === "function") {
          ytPlayer.playVideo();
        }
        state.status = "playing";
        syncOverlays();
        startWatchLoop();
        if (typeof options.onClipStart === "function") {
          options.onClipStart(state.segment);
        }
        if (!fromUserGesture) {
          ytAutoplayCheckId = setTimeout(() => {
            if (state.destroyed || state.status !== "playing") return;
            try {
              const ytSt = ytPlayer && typeof ytPlayer.getPlayerState === "function" ? ytPlayer.getPlayerState() : -1;
              // YT.PlayerState: PLAYING=1, BUFFERING=3
              if (ytSt !== 1 && ytSt !== 3) {
                stopPolling();
                state.status = "awaiting-play";
                syncOverlays();
              }
            } catch (_e) {}
          }, 2200);
        }
      } catch (_err) {
        state.status = "awaiting-play";
        syncOverlays();
      }
    }

    function playMain({ isReplay = false, fromUserGesture = false } = {}) {
      if (isReplay) {
        if (maxReplays !== Infinity && state.replaysUsed >= maxReplays) return false;
        state.replaysUsed++;
        if (typeof options.onReplay === "function") {
          options.onReplay(state.replaysUsed, maxReplays);
        }
      }
      playSegment("main", { fromUserGesture });
      return true;
    }

    function replay({ fromUserGesture = true } = {}) {
      return playMain({ isReplay: true, fromUserGesture });
    }

    function playReveal({ fromUserGesture = true } = {}) {
      if (!cfg.hasRevealSegment) return false;
      playSegment("reveal", { fromUserGesture });
      return true;
    }

    function initEngine() {
      stopPolling();
      state.hasError = false;
      state.errorMessage = "";
      state.status = "loading";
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

        videoEl.addEventListener("timeupdate", () => {
          if (state.destroyed || state.status !== "playing") return;
          const cur = Number(videoEl.currentTime) || 0;
          state.currentTime = cur;
          updateProgressUI(cur);
          if (state.activeEnd !== null && cur >= state.activeEnd - 0.08) {
            handleSegmentReachedEnd();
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
            videoEl.currentTime = state.activeStart;
          } catch (_e) {}
          updateProgressUI(state.activeStart);
        });

        els.mediaSlot.appendChild(videoEl);
        videoEl.src = cfg.videoUrl;
        videoEl.load();

        if (autoplay) {
          playSegment("main", { fromUserGesture: false });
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
            autoplay: 0,
            controls: 0,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            disablekb: 1,
            fs: 0,
            playsinline: 1,
            start: Math.floor(cfg.startTime)
          };
          if (origin) playerVars.origin = origin;

          ytPlayer = new YT.Player(`${uid}-yt-host`, {
            videoId: cfg.videoId,
            width: "100%",
            height: "100%",
            playerVars,
            events: {
              onReady: () => {
                if (state.destroyed) return;
                clearTimeout(ytInitTimeoutId);
                ytReady = true;
                try {
                  const d = Number(ytPlayer.getDuration && ytPlayer.getDuration());
                  if (Number.isFinite(d) && d > 0) state.duration = d;
                } catch (_e) {}
                applyMuteToEngine();
                if (autoplay) {
                  playSegment("main", { fromUserGesture: false });
                } else {
                  state.status = "awaiting-play";
                  syncOverlays();
                }
              },
              onStateChange: (ev) => {
                if (state.destroyed) return;
                // YT.PlayerState.ENDED === 0
                if (ev && ev.data === 0 && state.status === "playing") {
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
        })
        .catch((err) => {
          if (state.destroyed) return;
          triggerError((err && err.message) || "تعذّر تحميل مشغّل يوتيوب.", {
            code: "api_load_error",
            isYoutubeEmbedError: true
          });
        });
    }

    // ربط الأحداث
    els.shield?.addEventListener("contextmenu", (e) => e.preventDefault());
    els.btnStart?.addEventListener("click", () => {
      playSegment(state.segment, { fromUserGesture: true });
    });
    els.btnReplay?.addEventListener("click", () => {
      replay({ fromUserGesture: true });
    });
    els.btnMute?.addEventListener("click", toggleMute);
    els.btnMuteEnded?.addEventListener("click", toggleMute);
    els.btnRetry?.addEventListener("click", () => {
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

    return {
      config: cfg,
      playMain,
      replay,
      playReveal,
      pause,
      setMuted,
      toggleMute,
      getState: () => ({ ...state, maxReplays }),
      destroy
    };
  }

  window.AlMaidanVideoScenePlayer = {
    DEFAULT_MAX_REPLAYS,
    extractYouTubeId,
    resolveVideoConfig,
    formatSeconds,
    mount
  };
})();
