/**
 * استوديو توقيت الفيديوهات (Video Timing & Cutoff Studio) — لوحة إدارة تعليلة
 * ---------------------------------------------------------------------------------
 * - يُحمَّل عند الطلب فقط (Lazy-Loaded) عبر TaaleelahLazyLoader.
 * - يدمج جميع أسئلة الفيديو من بنك الأسئلة + تعديلات Firebase الحالية بنفس السكيما 100%:
 *   startTime, questionEndTime (مع مزامنة stopBeforeAnswer و endTime),
 *   answerStartTime (اختياري، الافتراضي questionEndTime),
 *   answerEndTime (مع مزامنة revealEndTime), videoType, videoId, videoUrl, videoMode.
 * - مشغّل YouTube IFrame API و <video> مدمج مع قراءة وقت بدقة 0.1 ثانية، تحكم دقيق (-5/-1/-0.5/+0.5/+1/+5)،
 *   التقاط فوري للوقت الحالي، شريط زمني بصري تفاعلي، ومعاينة Zero-Leak ومعاينة مشهد الإجابة.
 * - تحقق صارم قبل الحفظ + حفظ فوري في Firebase + تصدير التعديلات JSON.
 */
(function () {
  "use strict";

  const SLOT_ID = "admin-ws-video-timing-slot";
  const PAGE_LIST_LIMIT = 80;

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeOverrideKey(raw) {
    return (
      String(raw || "")
        .trim()
        .replace(/[.#$\[\]\/\s]+/g, "_")
        .slice(0, 120) || "default"
    );
  }

  function extractYouTubeId(rawVal) {
    if (
      window.AlMaidanVideoScenePlayer &&
      typeof window.AlMaidanVideoScenePlayer.extractYouTubeId === "function"
    ) {
      return window.AlMaidanVideoScenePlayer.extractYouTubeId(rawVal);
    }
    const str = String(rawVal || "").trim();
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

  function normalizeArabic(raw) {
    return String(raw || "")
      .trim()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase();
  }

  function roundTenth(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
  }

  /**
   * تحليل مرن للتوقيت: يقبل الثواني (مثل 125 أو 125.5) أو MM:SS / MM:SS.s أو HH:MM:SS
   */
  function parseTimeInput(raw) {
    if (raw === undefined || raw === null) return null;
    const str = String(raw)
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/،/g, ".");
    if (!str) return null;

    if (str.includes(":")) {
      const parts = str.split(":").map((p) => Number(p.trim()));
      if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
      if (parts.length === 2) {
        return roundTenth(parts[0] * 60 + parts[1]);
      }
      if (parts.length === 3) {
        return roundTenth(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      }
      return NaN;
    }

    const num = Number(str);
    if (!Number.isFinite(num) || num < 0) return NaN;
    return roundTenth(num);
  }

  function formatTimePrecise(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(Number(sec))) return "--:--.-";
    const num = Math.max(0, Number(sec));
    const hrs = Math.floor(num / 3600);
    const mins = Math.floor((num % 3600) / 60);
    const rem = num % 60;
    const whole = Math.floor(rem);
    const tenth = Math.min(9, Math.floor((rem - whole) * 10 + 0.0001));
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenth}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenth}`;
  }

  function formatTimeForInput(sec) {
    if (sec === null || sec === undefined || sec === "" || !Number.isFinite(Number(sec))) return "";
    return String(roundTenth(Number(sec)));
  }

  function showToast(msg, kind = "info") {
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
      window.SeenJeemHostBridge.showToast(msg, kind);
    }
  }

  function isAdmin() {
    return Boolean(
      window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
    );
  }

  function resolveVideoFieldsFromQuestion(q) {
    const src = q && typeof q === "object" ? q : {};
    const cfg =
      window.AlMaidanVideoScenePlayer &&
      typeof window.AlMaidanVideoScenePlayer.resolveVideoConfig === "function"
        ? window.AlMaidanVideoScenePlayer.resolveVideoConfig(src)
        : null;

    const rawStart = src.startTime !== undefined && src.startTime !== null && src.startTime !== "" ? Number(src.startTime) : 0;
    const startTime = Number.isFinite(rawStart) && rawStart >= 0 ? roundTenth(rawStart) : 0;

    const cutoffCandidate =
      cfg && cfg.questionEndTime !== null
        ? cfg.questionEndTime
        : src.questionEndTime ?? src.stopBeforeAnswer ?? src.endTime;
    const cutoffNum =
      cutoffCandidate !== undefined && cutoffCandidate !== null && cutoffCandidate !== ""
        ? Number(cutoffCandidate)
        : null;
    const questionEndTime = Number.isFinite(cutoffNum) && cutoffNum > 0 ? roundTenth(cutoffNum) : null;

    const rawAnsStart =
      src.answerStartTime !== undefined && src.answerStartTime !== null && src.answerStartTime !== ""
        ? Number(src.answerStartTime)
        : null;
    const answerStartTime = Number.isFinite(rawAnsStart) && rawAnsStart >= 0 ? roundTenth(rawAnsStart) : null;

    const ansEndCandidate =
      cfg && cfg.answerEndTime !== null ? cfg.answerEndTime : src.answerEndTime ?? src.revealEndTime;
    const ansEndNum =
      ansEndCandidate !== undefined && ansEndCandidate !== null && ansEndCandidate !== ""
        ? Number(ansEndCandidate)
        : null;
    const answerEndTime = Number.isFinite(ansEndNum) && ansEndNum > 0 ? roundTenth(ansEndNum) : null;

    const videoUrl = String(src.videoUrl || "").trim();
    const videoId = extractYouTubeId(src.videoId) || extractYouTubeId(videoUrl);
    const videoType =
      String(src.videoType || "").trim().toLowerCase() === "mp4" || (!videoId && Boolean(videoUrl))
        ? "mp4"
        : "youtube";
    const videoMode =
      String(src.videoMode || "").trim().toLowerCase() === "complete-scene"
        ? "complete-scene"
        : "scene-question";

    return {
      videoType,
      videoUrl,
      videoId,
      videoMode,
      startTime,
      questionEndTime,
      answerStartTime,
      answerEndTime
    };
  }

  class VideoTimingStudioTab {
    constructor() {
      this._active = false;
      this._loading = false;
      this._saving = false;
      this._items = []; // { key, id, categoryId, categoryName, categoryIcon, hasFirebaseOverride, rawQuestion, ... }
      this._categories = []; // { id, name, icon, count }
      this._selectedId = "";

      // الفلاتر والبحث
      this._search = "";
      this._categoryFilter = "all";
      this._statusFilter = "all"; // all | no-cutoff | timed | modified
      this._listLimit = PAGE_LIST_LIMIT;
      this._mobileDrawerOpen = false;

      // نموذج السؤال المحدد حالياً
      this._draft = null;
      this._dirty = false;
      this._validationError = "";
      this._statusMessage = "";
      this._statusKind = "info"; // info | success | error | warn

      // حالة المشغّل
      this._ytPlayer = null;
      this._ytReady = false;
      this._mp4El = null;
      this._loadedMediaKey = "";
      this._isPlaying = false;
      this._isMuted = false;
      this._currentTime = 0;
      this._duration = 0;
      this._previewMode = "free"; // free | zero-leak | answer
      this._previewNotice = "";
      this._pollTimer = null;
      this._playerUid = "vts_player_host";

      // تعديلات الجلسة للتصدير الفوري
      this._sessionSavedMap = new Map();
    }

    _getSlot() {
      return document.getElementById(SLOT_ID);
    }

    async activate() {
      if (!isAdmin()) {
        const slot = this._getSlot();
        if (slot) {
          slot.innerHTML = `<div class="la-alert-box is-warn">⚠️ استوديو توقيت الفيديوهات متاح لحساب الأدمن فقط.</div>`;
        }
        return;
      }
      this._active = true;
      this._loading = true;
      this._render();

      try {
        if (
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.ensureFullBankLoaded === "function"
        ) {
          await window.SeenJeemHostBridge.ensureFullBankLoaded();
        }
      } catch (_e) {}

      if (!this._active) return;
      this._loadVideoQuestions();
      this._loading = false;
      this._render();
      this._syncPlayerForSelected(true);
    }

    deactivate() {
      this._active = false;
      this._destroyPlayer();
    }

    _loadVideoQuestions() {
      const bridge = window.SeenJeemHostBridge;
      const platform = window.AlMaidanPlatform;
      const allCats =
        bridge && typeof bridge.getAllCategories === "function" ? bridge.getAllCategories() : [];
      const qOverridesMap =
        platform && typeof platform.getAdminQuestionOverridesMap === "function"
          ? platform.getAdminQuestionOverridesMap() || {}
          : {};

      const items = [];
      const catCounts = new Map();
      const seenIds = new Set();

      (Array.isArray(allCats) ? allCats : []).forEach((cat) => {
        if (!cat || cat._isVirtualAggregate === true) return;
        const cid = String(cat.id || "").trim();
        const cname = String(cat.name || cid).trim();
        const cicon = String(cat.icon || "🎬").trim();
        const qs = Array.isArray(cat.questions) ? cat.questions : [];
        qs.forEach((q) => {
          if (!q || typeof q !== "object" || q.deleted === true) return;
          const isVideo =
            String(q.visualType || "").trim().toLowerCase() === "video" ||
            Boolean(String(q.videoId || "").trim()) ||
            Boolean(String(q.videoUrl || "").trim());
          if (!isVideo) return;
          const qid = String(q.id || "").trim();
          if (!qid || seenIds.has(qid)) return;
          seenIds.add(qid);

          const safeKey = sanitizeOverrideKey(qid);
          const hasFbOverride = Boolean(
            qOverridesMap[safeKey] ||
              qOverridesMap[qid] ||
              this._sessionSavedMap.has(qid)
          );
          const timing = resolveVideoFieldsFromQuestion(q);

          items.push({
            id: qid,
            categoryId: cid,
            categoryName: cname,
            categoryIcon: cicon,
            points: Number(q.points) || 400,
            question: String(q.question || "").trim(),
            answer: String(q.answer || "").trim(),
            hint: String(q.hint || "").trim(),
            explanation: String(q.explanation || "").trim(),
            hasFirebaseOverride: hasFbOverride,
            timing,
            rawQuestion: { ...q, categoryId: cid }
          });

          const prev = catCounts.get(cid) || { id: cid, name: cname, icon: cicon, count: 0 };
          prev.count++;
          catCounts.set(cid, prev);
        });
      });

      this._items = items;
      this._categories = Array.from(catCounts.values()).sort((a, b) => b.count - a.count);

      // اختيار أول سؤال إذا لم يوجد سؤال مختار أو اختفى
      const currentExists = this._selectedId && items.some((it) => it.id === this._selectedId);
      if (!currentExists && items.length > 0) {
        this._selectItem(items[0].id, { skipRender: true, skipPlayer: true });
      } else if (currentExists && !this._dirty) {
        this._selectItem(this._selectedId, { skipRender: true, skipPlayer: true });
      }
    }

    _getFilteredItems() {
      const qNorm = normalizeArabic(this._search);
      return this._items.filter((it) => {
        if (this._categoryFilter !== "all" && it.categoryId !== this._categoryFilter) {
          return false;
        }
        const hasCutoff =
          it.timing.questionEndTime !== null && it.timing.questionEndTime > it.timing.startTime;
        if (this._statusFilter === "no-cutoff" && hasCutoff) return false;
        if (this._statusFilter === "timed" && !hasCutoff) return false;
        if (this._statusFilter === "modified" && !it.hasFirebaseOverride) return false;

        if (qNorm) {
          const hay = normalizeArabic(
            `${it.id} ${it.question} ${it.answer} ${it.categoryName} ${it.timing.videoId} ${it.timing.videoUrl}`
          );
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });
    }

    _selectItem(itemId, { skipRender = false, skipPlayer = false } = {}) {
      const found = this._items.find((it) => it.id === itemId);
      if (!found) return;
      this._selectedId = found.id;
      this._draft = {
        id: found.id,
        categoryId: found.categoryId,
        categoryName: found.categoryName,
        points: found.points,
        question: found.question,
        answer: found.answer,
        hint: found.hint,
        explanation: found.explanation,
        videoType: found.timing.videoType,
        videoSourceInput:
          found.timing.videoType === "mp4"
            ? found.timing.videoUrl
            : found.timing.videoUrl || found.timing.videoId,
        videoId: found.timing.videoId,
        videoUrl: found.timing.videoUrl,
        videoMode: found.timing.videoMode,
        startTimeText: formatTimeForInput(found.timing.startTime),
        cutoffTimeText: formatTimeForInput(found.timing.questionEndTime),
        answerStartText: formatTimeForInput(found.timing.answerStartTime),
        answerEndText: formatTimeForInput(found.timing.answerEndTime)
      };
      this._dirty = false;
      this._validationError = "";
      this._statusMessage = "";
      this._previewMode = "free";
      this._previewNotice = "";
      this._mobileDrawerOpen = false;
      this._currentTime = found.timing.startTime || 0;

      if (!skipRender) this._render();
      if (!skipPlayer) this._syncPlayerForSelected(true);
    }

    _getParsedDraftTimings() {
      const d = this._draft;
      if (!d) {
        return {
          start: 0,
          cutoff: null,
          answerStart: null,
          answerEnd: null,
          effectiveAnswerStart: null
        };
      }
      const rawStart = parseTimeInput(d.startTimeText);
      const start = rawStart === null ? 0 : rawStart;
      const cutoff = parseTimeInput(d.cutoffTimeText);
      const answerStart = parseTimeInput(d.answerStartText);
      const answerEnd = parseTimeInput(d.answerEndText);
      const effectiveAnswerStart =
        answerStart !== null && !Number.isNaN(answerStart)
          ? answerStart
          : cutoff !== null && !Number.isNaN(cutoff)
            ? cutoff
            : null;
      return { start, cutoff, answerStart, answerEnd, effectiveAnswerStart };
    }

    _validateDraft() {
      const d = this._draft;
      if (!d) return "لم يتم اختيار أي سؤال فيديو.";

      const t = this._getParsedDraftTimings();
      if (!String(d.question || "").trim()) return "نص السؤال مطلوب.";
      if (!String(d.answer || "").trim()) return "نص الإجابة مطلوب.";

      const srcRaw = String(d.videoSourceInput || "").trim();
      const ytId = extractYouTubeId(srcRaw);
      const isHttpMp4 = /^https?:\/\//i.test(srcRaw) && !ytId;
      if (!ytId && !isHttpMp4) {
        return "يرجى إدخال معرّف أو رابط يوتيوب صالح (11 حرفاً) أو رابط فيديو MP4 مباشر.";
      }

      if (Number.isNaN(t.start) || t.start < 0) {
        return "توقيت بداية السؤال غير صالح (استخدم ثوانٍ مثل 12.5 أو صيغة MM:SS).";
      }
      if (t.cutoff === null || Number.isNaN(t.cutoff)) {
        return "يجب تحديد نقطة القطع (نهاية مقطع السؤال — Zero-Leak) قبل الحفظ لمنع تسريب الإجابة.";
      }
      if (t.start >= t.cutoff) {
        return `بداية مقطع السؤال (${formatTimePrecise(t.start)}) يجب أن تكون أصغر من نقطة القطع (${formatTimePrecise(t.cutoff)}).`;
      }
      if (this._duration > 0 && t.cutoff > this._duration + 0.5) {
        return `نقطة القطع (${formatTimePrecise(t.cutoff)}) أكبر من مدة الفيديو الكاملة (${formatTimePrecise(this._duration)}).`;
      }
      if (t.answerStart !== null) {
        if (Number.isNaN(t.answerStart) || t.answerStart < 0) {
          return "توقيت بداية مقطع الإجابة غير صالح.";
        }
        if (this._duration > 0 && t.answerStart >= this._duration) {
          return "بداية مقطع الإجابة يجب أن تكون أصغر من مدة الفيديو الكاملة.";
        }
      }
      if (t.answerEnd !== null) {
        if (Number.isNaN(t.answerEnd)) {
          return "توقيت نهاية مقطع الإجابة غير صالح.";
        }
        const ansStart = t.effectiveAnswerStart !== null ? t.effectiveAnswerStart : t.cutoff;
        if (t.answerEnd <= ansStart) {
          return `نهاية مقطع الإجابة (${formatTimePrecise(t.answerEnd)}) يجب أن تكون أكبر من بداية مقطع الإجابة (${formatTimePrecise(ansStart)}).`;
        }
        if (this._duration > 0 && t.answerEnd > this._duration + 0.5) {
          return `نهاية مقطع الإجابة (${formatTimePrecise(t.answerEnd)}) أكبر من مدة الفيديو الكاملة (${formatTimePrecise(this._duration)}).`;
        }
      }
      return "";
    }

    /* =========================================================
       محرك مشغّل الفيديو المدمج (YouTube IFrame API + MP4)
       ========================================================= */
    _stopPolling() {
      if (this._pollTimer) {
        clearInterval(this._pollTimer);
        this._pollTimer = null;
      }
    }

    _destroyPlayer() {
      this._stopPolling();
      this._ytReady = false;
      this._isPlaying = false;
      this._loadedMediaKey = "";
      try {
        if (this._ytPlayer && typeof this._ytPlayer.destroy === "function") {
          this._ytPlayer.destroy();
        }
      } catch (_e) {}
      this._ytPlayer = null;
      try {
        if (this._mp4El) {
          this._mp4El.pause();
          this._mp4El.removeAttribute("src");
          this._mp4El.load();
        }
      } catch (_e) {}
      this._mp4El = null;
    }

    async _syncPlayerForSelected(forceReload = false) {
      if (!this._active || !this._draft) return;
      const slot = this._getSlot();
      if (!slot) return;
      const stage = slot.querySelector("#vts-player-stage");
      if (!stage) return;

      const srcRaw = String(this._draft.videoSourceInput || "").trim();
      const ytId = extractYouTubeId(srcRaw) || extractYouTubeId(this._draft.videoId);
      const isYouTube = Boolean(ytId);
      const mediaKey = isYouTube ? `yt:${ytId}` : `mp4:${srcRaw}`;

      if (!forceReload && this._loadedMediaKey === mediaKey && (this._ytPlayer || this._mp4El)) {
        return;
      }

      this._destroyPlayer();
      this._duration = 0;
      this._currentTime = this._getParsedDraftTimings().start || 0;
      this._loadedMediaKey = mediaKey;

      if (!isYouTube && !srcRaw) {
        stage.innerHTML = `<div class="vts-player-placeholder">أدخل رابط أو معرّف فيديو لعرض المشغّل.</div>`;
        this._updateLiveReadoutDOM();
        return;
      }

      if (!isYouTube) {
        stage.innerHTML = `<video id="vts-mp4-video" class="vts-mp4-video" playsinline preload="metadata" src="${escapeHtml(srcRaw)}"></video>`;
        const vid = stage.querySelector("#vts-mp4-video");
        if (!vid) return;
        this._mp4El = vid;
        vid.muted = this._isMuted;
        vid.addEventListener("loadedmetadata", () => {
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            this._duration = roundTenth(vid.duration);
          }
          const initialStart = this._getParsedDraftTimings().start || 0;
          if (initialStart > 0 && initialStart < this._duration) {
            vid.currentTime = initialStart;
          }
          this._updateLiveReadoutDOM();
          this._updateTimelineDOM();
        });
        vid.addEventListener("play", () => {
          this._isPlaying = true;
          this._updatePlayPauseButtonDOM();
        });
        vid.addEventListener("pause", () => {
          this._isPlaying = false;
          this._updatePlayPauseButtonDOM();
        });
        vid.addEventListener("timeupdate", () => {
          this._handleLiveTick(Number(vid.currentTime) || 0);
        });
        this._startPolling();
        return;
      }

      // YouTube IFrame API
      stage.innerHTML = `<div id="${this._playerUid}" class="vts-yt-host"></div>`;
      const preloadApi =
        window.AlMaidanVideoScenePlayer &&
        typeof window.AlMaidanVideoScenePlayer.preloadYouTubeAPI === "function"
          ? window.AlMaidanVideoScenePlayer.preloadYouTubeAPI
          : null;

      try {
        const YT = preloadApi ? await preloadApi() : window.YT;
        if (!this._active || this._loadedMediaKey !== mediaKey) return;
        if (!YT || typeof YT.Player !== "function") {
          stage.innerHTML = `<div class="vts-player-placeholder">⚠️ تعذّر تحميل YouTube IFrame API — تحقق من الاتصال بالإنترنت.</div>`;
          return;
        }
        const initialStart = Math.max(0, Math.floor(this._getParsedDraftTimings().start || 0));
        this._ytPlayer = new YT.Player(this._playerUid, {
          videoId: ytId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            start: initialStart
          },
          events: {
            onReady: (ev) => {
              if (!this._active || this._loadedMediaKey !== mediaKey) return;
              this._ytReady = true;
              try {
                const dur = Number(ev.target.getDuration && ev.target.getDuration());
                if (Number.isFinite(dur) && dur > 0) this._duration = roundTenth(dur);
                if (this._isMuted && typeof ev.target.mute === "function") ev.target.mute();
              } catch (_e) {}
              this._updateLiveReadoutDOM();
              this._updateTimelineDOM();
              this._startPolling();
            },
            onStateChange: (ev) => {
              if (!this._active || this._loadedMediaKey !== mediaKey) return;
              const st = ev && ev.data;
              this._isPlaying = st === 1 || st === 3;
              if (st === 1) {
                try {
                  const dur = Number(ev.target.getDuration && ev.target.getDuration());
                  if (Number.isFinite(dur) && dur > 0 && this._duration !== roundTenth(dur)) {
                    this._duration = roundTenth(dur);
                    this._updateTimelineDOM();
                  }
                } catch (_e) {}
              }
              this._updatePlayPauseButtonDOM();
            },
            onError: (ev) => {
              if (!this._active) return;
              this._previewNotice = `⚠️ تعذّر تشغيل فيديو يوتيوب (رمز الخطأ: ${ev ? ev.data : "غير معروف"}).`;
              this._updatePreviewNoticeDOM();
            }
          }
        });
      } catch (err) {
        if (!this._active) return;
        stage.innerHTML = `<div class="vts-player-placeholder">⚠️ ${escapeHtml((err && err.message) || "تعذّر تهيئة مشغّل يوتيوب.")}</div>`;
      }
    }

    _readPlayerTime() {
      try {
        if (this._mp4El) {
          const cur = Number(this._mp4El.currentTime);
          if (Number.isFinite(cur)) return cur;
        }
        if (this._ytPlayer && this._ytReady && typeof this._ytPlayer.getCurrentTime === "function") {
          const cur = Number(this._ytPlayer.getCurrentTime());
          if (Number.isFinite(cur)) return cur;
        }
      } catch (_e) {}
      return this._currentTime;
    }

    _seekTo(targetSec, autoPlay = null) {
      const maxDur = this._duration > 0 ? this._duration : Infinity;
      const clamped = roundTenth(Math.min(maxDur, Math.max(0, Number(targetSec) || 0)));
      this._currentTime = clamped;
      try {
        if (this._mp4El) {
          this._mp4El.currentTime = clamped;
          if (autoPlay === true) this._mp4El.play().catch(() => {});
          else if (autoPlay === false) this._mp4El.pause();
        } else if (this._ytPlayer && this._ytReady) {
          if (typeof this._ytPlayer.seekTo === "function") {
            this._ytPlayer.seekTo(clamped, true);
          }
          if (autoPlay === true && typeof this._ytPlayer.playVideo === "function") {
            this._ytPlayer.playVideo();
          } else if (autoPlay === false && typeof this._ytPlayer.pauseVideo === "function") {
            this._ytPlayer.pauseVideo();
          }
        }
      } catch (_e) {}
      this._updateLiveReadoutDOM();
      this._updateTimelineDOM();
    }

    _togglePlayPause() {
      this._previewMode = "free";
      this._previewNotice = "";
      this._updatePreviewNoticeDOM();
      try {
        if (this._mp4El) {
          if (this._mp4El.paused) this._mp4El.play().catch(() => {});
          else this._mp4El.pause();
          return;
        }
        if (this._ytPlayer && this._ytReady) {
          if (this._isPlaying && typeof this._ytPlayer.pauseVideo === "function") {
            this._ytPlayer.pauseVideo();
          } else if (typeof this._ytPlayer.playVideo === "function") {
            this._ytPlayer.playVideo();
          }
        }
      } catch (_e) {}
    }

    _pausePlayer() {
      try {
        if (this._mp4El) this._mp4El.pause();
        if (this._ytPlayer && this._ytReady && typeof this._ytPlayer.pauseVideo === "function") {
          this._ytPlayer.pauseVideo();
        }
      } catch (_e) {}
      this._isPlaying = false;
      this._updatePlayPauseButtonDOM();
    }

    _toggleMute() {
      this._isMuted = !this._isMuted;
      try {
        if (this._mp4El) this._mp4El.muted = this._isMuted;
        if (this._ytPlayer && this._ytReady) {
          if (this._isMuted && typeof this._ytPlayer.mute === "function") this._ytPlayer.mute();
          else if (!this._isMuted && typeof this._ytPlayer.unMute === "function") this._ytPlayer.unMute();
        }
      } catch (_e) {}
      const slot = this._getSlot();
      const btn = slot && slot.querySelector('[data-vts-action="mute"]');
      if (btn) {
        btn.textContent = this._isMuted ? "🔇 مكتوم" : "🔊 الصوت";
        btn.setAttribute("aria-pressed", this._isMuted ? "true" : "false");
      }
    }

    _startZeroLeakPreview() {
      const t = this._getParsedDraftTimings();
      if (t.cutoff === null || Number.isNaN(t.cutoff) || Number.isNaN(t.start) || t.start >= t.cutoff) {
        this._previewNotice = "⚠️ حدّد بداية السؤال ونقطة القطع بشكل صحيح أولاً قبل معاينة Zero-Leak.";
        this._updatePreviewNoticeDOM();
        return;
      }
      this._previewMode = "zero-leak";
      this._previewNotice = `🔒 معاينة كلاعب (Zero-Leak): التشغيل من ${formatTimePrecise(t.start)} مع إيقاف إجباري عند ${formatTimePrecise(t.cutoff)}`;
      this._updatePreviewNoticeDOM();
      this._seekTo(t.start, true);
    }

    _startAnswerPreview() {
      const t = this._getParsedDraftTimings();
      const startAns = t.effectiveAnswerStart;
      if (startAns === null || Number.isNaN(startAns)) {
        this._previewNotice = "⚠️ حدّد نقطة القطع أو بداية مقطع الإجابة أولاً لمعاينة مشهد الإجابة.";
        this._updatePreviewNoticeDOM();
        return;
      }
      if (t.answerEnd !== null && !Number.isNaN(t.answerEnd) && t.answerEnd <= startAns) {
        this._previewNotice = "⚠️ نهاية مشهد الإجابة يجب أن تكون أكبر من بدايته.";
        this._updatePreviewNoticeDOM();
        return;
      }
      this._previewMode = "answer";
      const endLabel = t.answerEnd !== null ? formatTimePrecise(t.answerEnd) : "نهاية الفيديو";
      this._previewNotice = `🎬 معاينة مشهد الإجابة: من ${formatTimePrecise(startAns)} حتى ${endLabel}`;
      this._updatePreviewNoticeDOM();
      this._seekTo(startAns, true);
    }

    _startPolling() {
      this._stopPolling();
      this._pollTimer = setInterval(() => {
        if (!this._active) return;
        const cur = this._readPlayerTime();
        if (this._ytPlayer && this._ytReady && typeof this._ytPlayer.getDuration === "function") {
          try {
            const d = Number(this._ytPlayer.getDuration());
            if (Number.isFinite(d) && d > 0 && Math.abs(d - this._duration) > 0.3) {
              this._duration = roundTenth(d);
              this._updateTimelineDOM();
            }
          } catch (_e) {}
        }
        this._handleLiveTick(cur);
      }, 80);
    }

    _handleLiveTick(rawCur) {
      const cur = roundTenth(Number(rawCur) || 0);
      this._currentTime = cur;

      if (this._isPlaying && this._previewMode === "zero-leak") {
        const t = this._getParsedDraftTimings();
        if (t.cutoff !== null && !Number.isNaN(t.cutoff) && cur >= t.cutoff - 0.06) {
          this._pausePlayer();
          this._seekTo(t.cutoff, false);
          this._previewMode = "free";
          this._previewNotice = `🛑 توقف إجباري عند نقطة القطع (${formatTimePrecise(t.cutoff)}) — معاينة Zero-Leak ناجحة!`;
          this._updatePreviewNoticeDOM();
        }
      } else if (this._isPlaying && this._previewMode === "answer") {
        const t = this._getParsedDraftTimings();
        if (t.answerEnd !== null && !Number.isNaN(t.answerEnd) && cur >= t.answerEnd - 0.06) {
          this._pausePlayer();
          this._seekTo(t.answerEnd, false);
          this._previewMode = "free";
          this._previewNotice = `✅ انتهى مشهد الإجابة عند ${formatTimePrecise(t.answerEnd)}.`;
          this._updatePreviewNoticeDOM();
        }
      }

      this._updateLiveReadoutDOM();
      this._updatePlayheadDOM();
    }

    _updateLiveReadoutDOM() {
      const slot = this._getSlot();
      if (!slot) return;
      const clockEl = slot.querySelector("#vts-live-clock");
      const secEl = slot.querySelector("#vts-live-sec");
      const durEl = slot.querySelector("#vts-live-dur");
      if (clockEl) clockEl.textContent = formatTimePrecise(this._currentTime);
      if (secEl) secEl.textContent = `${roundTenth(this._currentTime).toFixed(1)} ث`;
      if (durEl) {
        durEl.textContent = this._duration > 0 ? formatTimePrecise(this._duration) : "--:--.-";
      }
    }

    _updatePlayPauseButtonDOM() {
      const slot = this._getSlot();
      if (!slot) return;
      const btn = slot.querySelector('[data-vts-action="toggle-play"]');
      if (btn) {
        btn.textContent = this._isPlaying ? "⏸ إيقاف" : "▶ تشغيل";
      }
    }

    _updatePreviewNoticeDOM() {
      const slot = this._getSlot();
      if (!slot) return;
      const box = slot.querySelector("#vts-preview-notice");
      if (!box) return;
      if (this._previewNotice) {
        box.hidden = false;
        box.textContent = this._previewNotice;
      } else {
        box.hidden = true;
        box.textContent = "";
      }
    }

    _getTimelineMaxSeconds() {
      const t = this._getParsedDraftTimings();
      const maxCandidate = Math.max(
        this._duration || 0,
        Number.isFinite(t.start) ? t.start : 0,
        Number.isFinite(t.cutoff) ? t.cutoff : 0,
        Number.isFinite(t.answerStart) ? t.answerStart : 0,
        Number.isFinite(t.answerEnd) ? t.answerEnd : 0,
        this._currentTime || 0
      );
      if (this._duration > 0) return Math.max(this._duration, maxCandidate);
      return Math.max(60, Math.ceil(maxCandidate * 1.15));
    }

    _updatePlayheadDOM() {
      const slot = this._getSlot();
      if (!slot) return;
      const head = slot.querySelector("#vts-tl-playhead");
      if (!head) return;
      const total = this._getTimelineMaxSeconds();
      const pct = Math.min(100, Math.max(0, (this._currentTime / total) * 100));
      head.style.left = `${pct.toFixed(2)}%`;
    }

    _updateTimelineDOM() {
      const slot = this._getSlot();
      if (!slot) return;
      const t = this._getParsedDraftTimings();
      const total = this._getTimelineMaxSeconds();
      const toPct = (v) => Math.min(100, Math.max(0, (v / total) * 100));

      const qSeg = slot.querySelector("#vts-tl-q-seg");
      const cutoffPin = slot.querySelector("#vts-tl-cutoff-pin");
      const aSeg = slot.querySelector("#vts-tl-a-seg");
      const legendEl = slot.querySelector("#vts-tl-legend");

      if (qSeg) {
        if (Number.isFinite(t.start) && t.cutoff !== null && Number.isFinite(t.cutoff) && t.cutoff > t.start) {
          const left = toPct(t.start);
          const width = Math.max(0.8, toPct(t.cutoff) - left);
          qSeg.style.left = `${left.toFixed(2)}%`;
          qSeg.style.width = `${width.toFixed(2)}%`;
          qSeg.hidden = false;
        } else {
          qSeg.hidden = true;
        }
      }

      if (cutoffPin) {
        if (t.cutoff !== null && Number.isFinite(t.cutoff)) {
          cutoffPin.style.left = `${toPct(t.cutoff).toFixed(2)}%`;
          cutoffPin.hidden = false;
        } else {
          cutoffPin.hidden = true;
        }
      }

      if (aSeg) {
        const aStart = t.effectiveAnswerStart;
        const aEnd = t.answerEnd !== null && Number.isFinite(t.answerEnd) ? t.answerEnd : this._duration > 0 ? this._duration : null;
        if (aStart !== null && Number.isFinite(aStart) && aEnd !== null && aEnd > aStart) {
          const left = toPct(aStart);
          const width = Math.max(0.8, toPct(aEnd) - left);
          aSeg.style.left = `${left.toFixed(2)}%`;
          aSeg.style.width = `${width.toFixed(2)}%`;
          aSeg.hidden = false;
        } else {
          aSeg.hidden = true;
        }
      }

      if (legendEl) {
        const qText =
          Number.isFinite(t.start) && t.cutoff !== null && Number.isFinite(t.cutoff)
            ? `${formatTimePrecise(t.start)} ← ${formatTimePrecise(t.cutoff)} (${roundTenth(t.cutoff - t.start)}ث)`
            : "غير مكتمل";
        const cText = t.cutoff !== null && Number.isFinite(t.cutoff) ? formatTimePrecise(t.cutoff) : "غير محدد";
        const aStart = t.effectiveAnswerStart;
        const aText =
          aStart !== null && Number.isFinite(aStart)
            ? `${formatTimePrecise(aStart)} ← ${t.answerEnd !== null && Number.isFinite(t.answerEnd) ? formatTimePrecise(t.answerEnd) : "نهاية الفيديو"}`
            : "غير محدد";
        legendEl.innerHTML = `
          <span class="vts-legend-item"><i class="vts-swatch is-q"></i> السؤال: <strong dir="ltr">${escapeHtml(qText)}</strong></span>
          <span class="vts-legend-item"><i class="vts-swatch is-cut"></i> القطع (Zero-Leak): <strong dir="ltr">${escapeHtml(cText)}</strong></span>
          <span class="vts-legend-item"><i class="vts-swatch is-ans"></i> الإجابة: <strong dir="ltr">${escapeHtml(aText)}</strong></span>
        `;
      }

      this._updatePlayheadDOM();
    }

    /* =========================================================
       الحفظ إلى Firebase + التصدير JSON
       ========================================================= */
    async _saveCurrentToFirebase() {
      if (this._saving || !this._draft) return;
      const errMsg = this._validateDraft();
      if (errMsg) {
        this._validationError = errMsg;
        this._statusMessage = "";
        this._renderValidationBox();
        return;
      }

      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.saveAdminPerQuestionOverride !== "function") {
        this._validationError = "خدمة الحفظ في Firebase غير متاحة حالياً.";
        this._renderValidationBox();
        return;
      }

      const item = this._items.find((it) => it.id === this._draft.id);
      const baseRaw = item && item.rawQuestion ? { ...item.rawQuestion } : {};
      const t = this._getParsedDraftTimings();
      const srcRaw = String(this._draft.videoSourceInput || "").trim();
      const ytId = extractYouTubeId(srcRaw);
      const videoType = ytId ? "youtube" : "mp4";

      const updatedQuestion = {
        ...baseRaw,
        id: this._draft.id,
        categoryId: this._draft.categoryId,
        points: Number(this._draft.points) || Number(baseRaw.points) || 400,
        visualType: "video",
        question: String(this._draft.question || "").trim(),
        answer: String(this._draft.answer || "").trim(),
        hint: String(this._draft.hint || "").trim(),
        explanation: String(this._draft.explanation || "").trim(),
        videoType,
        videoId: ytId || "",
        videoUrl: videoType === "mp4" ? srcRaw : srcRaw.startsWith("http") ? srcRaw : "",
        videoMode: this._draft.videoMode === "complete-scene" ? "complete-scene" : "scene-question",
        startTime: t.start,
        questionEndTime: t.cutoff,
        stopBeforeAnswer: t.cutoff,
        endTime: t.cutoff,
        answerStartTime: t.answerStart !== null ? t.answerStart : null,
        answerEndTime: t.answerEnd !== null ? t.answerEnd : null,
        revealEndTime: t.answerEnd !== null ? t.answerEnd : null
      };

      this._saving = true;
      this._validationError = "";
      this._statusMessage = "⏳ جاري الحفظ والنشر المباشر إلى Firebase...";
      this._statusKind = "info";
      this._renderValidationBox();
      this._updateSaveButtonDOM();

      try {
        await platform.saveAdminPerQuestionOverride(updatedQuestion, {
          bumpVersion: true,
          action: "updated"
        });
        this._sessionSavedMap.set(updatedQuestion.id, updatedQuestion);
        this._dirty = false;
        this._loadVideoQuestions();
        this._selectItem(updatedQuestion.id, { skipRender: true, skipPlayer: true });
        this._statusMessage = "✅ تم الحفظ المباشر في Firebase وتحديث بنك الأسئلة للاعبين فوراً!";
        this._statusKind = "success";
        showToast("✅ تم حفظ توقيت الفيديو ونشره في Firebase بنجاح!", "success");
        this._render();
        this._syncPlayerForSelected(true);
      } catch (err) {
        this._validationError = (err && err.message) || "تعذّر الحفظ في Firebase.";
        this._statusMessage = "";
        showToast("❌ فشل الحفظ في Firebase — تحقق من الصلاحيات والاتصال.", "error");
        this._renderValidationBox();
      } finally {
        this._saving = false;
        this._updateSaveButtonDOM();
      }
    }

    _exportModifiedJson() {
      const platform = window.AlMaidanPlatform;
      const overridesMap =
        platform && typeof platform.getAdminQuestionOverridesMap === "function"
          ? platform.getAdminQuestionOverridesMap() || {}
          : {};

      const exportItems = [];
      const seen = new Set();

      this._sessionSavedMap.forEach((q, id) => {
        seen.add(id);
        exportItems.push(q);
      });

      this._items.forEach((it) => {
        if (seen.has(it.id)) return;
        const sk = sanitizeOverrideKey(it.id);
        if (overridesMap[sk] || overridesMap[it.id]) {
          seen.add(it.id);
          exportItems.push({
            id: it.id,
            categoryId: it.categoryId,
            points: it.points,
            visualType: "video",
            question: it.question,
            answer: it.answer,
            videoType: it.timing.videoType,
            videoId: it.timing.videoId,
            videoUrl: it.timing.videoUrl,
            videoMode: it.timing.videoMode,
            startTime: it.timing.startTime,
            questionEndTime: it.timing.questionEndTime,
            stopBeforeAnswer: it.timing.questionEndTime,
            endTime: it.timing.questionEndTime,
            ...(it.timing.answerStartTime !== null ? { answerStartTime: it.timing.answerStartTime } : {}),
            ...(it.timing.answerEndTime !== null
              ? { answerEndTime: it.timing.answerEndTime, revealEndTime: it.timing.answerEndTime }
              : {})
          });
        }
      });

      if (exportItems.length === 0) {
        showToast("ℹ️ لا توجد أسئلة فيديو معدَّلة في Firebase للتصدير بعد.", "info");
        return;
      }

      const payload = {
        exportedAt: new Date().toISOString(),
        exportedBy: "Taaleelah Video Timing & Cutoff Studio",
        count: exportItems.length,
        questions: exportItems
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `taaleelah-video-timings-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`⬇️ تم تصدير ${exportItems.length} سؤال فيديو معدَّل بنجاح.`, "success");
    }

    _updateSaveButtonDOM() {
      const slot = this._getSlot();
      const btn = slot && slot.querySelector('[data-vts-action="save-firebase"]');
      if (!btn) return;
      btn.disabled = this._saving;
      btn.textContent = this._saving ? "⏳ جاري الحفظ..." : "☁️ حفظ مباشر إلى Firebase";
    }

    _renderValidationBox() {
      const slot = this._getSlot();
      if (!slot) return;
      const box = slot.querySelector("#vts-feedback-slot");
      if (!box) return;
      if (this._validationError) {
        box.hidden = false;
        box.className = "vts-feedback-box is-error";
        box.textContent = `⚠️ ${this._validationError}`;
      } else if (this._statusMessage) {
        box.hidden = false;
        box.className = `vts-feedback-box is-${this._statusKind}`;
        box.textContent = this._statusMessage;
      } else {
        box.hidden = true;
        box.textContent = "";
      }
    }

    /* =========================================================
       التصيير الكامل للواجهة (RTL Responsive)
       ========================================================= */
    _render() {
      const slot = this._getSlot();
      if (!slot) return;

      const filtered = this._getFilteredItems();
      const totalCount = this._items.length;
      const noCutoffCount = this._items.filter(
        (it) => it.timing.questionEndTime === null || it.timing.questionEndTime <= it.timing.startTime
      ).length;
      const modifiedCount = this._items.filter((it) => it.hasFirebaseOverride).length;

      const currentIdx = filtered.findIndex((it) => it.id === this._selectedId);
      const hasPrev = currentIdx > 0;
      const hasNext = currentIdx >= 0 && currentIdx < filtered.length - 1;
      const visibleList = filtered.slice(0, this._listLimit);

      const d = this._draft;

      slot.innerHTML = `
        <div class="vts-root">
          <!-- الشريط العلوي للاستوديو -->
          <div class="vts-top-bar">
            <div class="vts-top-title-wrap">
              <h3 class="vts-title">🎬 استوديو توقيت الفيديوهات (Zero-Leak Cutoff Studio)</h3>
              <div class="vts-summary-chips">
                <span class="vts-chip">الإجمالي: <strong>${totalCount.toLocaleString("en-US")}</strong></span>
                <span class="vts-chip ${noCutoffCount > 0 ? "is-warn" : "is-ok"}">بدون نقطة قطع: <strong>${noCutoffCount.toLocaleString("en-US")}</strong></span>
                <span class="vts-chip is-accent">تعديلات <bdi>Firebase</bdi>: <strong>${modifiedCount.toLocaleString("en-US")}</strong></span>
              </div>
            </div>
            <div class="vts-top-actions">
              <button type="button" class="btn btn-secondary btn-xs vts-mobile-drawer-btn" data-vts-action="toggle-drawer">
                📋 قائمة الفيديوهات (${filtered.length}) ${this._mobileDrawerOpen ? "▲" : "▼"}
              </button>
              <button type="button" class="btn btn-gold-outline btn-xs" data-vts-action="export-json">
                ⬇️ تصدير التعديلات JSON (${modifiedCount})
              </button>
            </div>
          </div>

          ${
            this._loading
              ? `<div class="la-empty-state">⏳ جاري تحميل بنك أسئلة الفيديو ودمج تعديلات Firebase...</div>`
              : `<div class="vts-workspace-grid">
                  <!-- العمود الجانبي: البحث والفلاتر وقائمة الأسئلة (درج قابل للطي على الموبايل) -->
                  <aside class="vts-sidebar${this._mobileDrawerOpen ? " is-open" : ""}" aria-label="قائمة أسئلة الفيديو">
                    <div class="vts-filter-box">
                      <input
                        type="search"
                        id="vts-search-input"
                        class="text-input vts-search-input"
                        placeholder="ابحث بالسؤال أو الإجابة أو معرّف الفيديو..."
                        value="${escapeHtml(this._search)}"
                        autocomplete="off"
                      />
                      <select id="vts-category-select" class="text-input vts-select" aria-label="فلترة حسب الفئة">
                        <option value="all">كل الفئات (${this._categories.length})</option>
                        ${this._categories
                          .map(
                            (c) =>
                              `<option value="${escapeHtml(c.id)}"${this._categoryFilter === c.id ? " selected" : ""}>${escapeHtml(c.icon)} ${escapeHtml(c.name)} (${c.count})</option>`
                          )
                          .join("")}
                      </select>
                      <div class="vts-status-pills" role="group" aria-label="فلتر حالة التوقيت">
                        <button type="button" class="vts-pill${this._statusFilter === "all" ? " is-active" : ""}" data-vts-status="all">الكل</button>
                        <button type="button" class="vts-pill${this._statusFilter === "no-cutoff" ? " is-active" : ""}" data-vts-status="no-cutoff">بدون قطع</button>
                        <button type="button" class="vts-pill${this._statusFilter === "timed" ? " is-active" : ""}" data-vts-status="timed">محدَّد</button>
                        <button type="button" class="vts-pill${this._statusFilter === "modified" ? " is-active" : ""}" data-vts-status="modified">مُعدَّل ☁️</button>
                      </div>
                    </div>

                    <div class="vts-list-meta">
                      <span>المعروض: <strong>${filtered.length}</strong> من ${totalCount}</span>
                      ${currentIdx >= 0 ? `<span>السؤال <strong>${currentIdx + 1}</strong> / ${filtered.length}</span>` : ""}
                    </div>

                    <div class="vts-question-list" role="listbox" aria-label="نتائج أسئلة الفيديو">
                      ${
                        visibleList.length === 0
                          ? `<div class="la-empty-state">لا توجد أسئلة فيديو مطابقة للفلتر الحالي.</div>`
                          : visibleList
                              .map((it) => {
                                const isSel = it.id === this._selectedId;
                                const hasCut =
                                  it.timing.questionEndTime !== null &&
                                  it.timing.questionEndTime > it.timing.startTime;
                                return `
                                  <button
                                    type="button"
                                    class="vts-q-item${isSel ? " is-selected" : ""}"
                                    data-vts-select="${escapeHtml(it.id)}"
                                    role="option"
                                    aria-selected="${isSel ? "true" : "false"}"
                                  >
                                    <div class="vts-q-item-top">
                                      <span class="vts-q-cat">${escapeHtml(it.categoryIcon)} ${escapeHtml(it.categoryName)}</span>
                                      <div class="vts-q-badges">
                                        ${it.hasFirebaseOverride ? `<span class="vts-mini-tag is-fb">☁️</span>` : ""}
                                        <span class="vts-mini-tag ${hasCut ? "is-ok" : "is-missing"}" dir="ltr">
                                          ${hasCut ? `${it.timing.startTime}–${it.timing.questionEndTime}s` : "بلا قطع"}
                                        </span>
                                      </div>
                                    </div>
                                    <div class="vts-q-item-text">${escapeHtml(it.question)}</div>
                                    <div class="vts-q-item-sub">
                                      <span>💡 ${escapeHtml(it.answer)}</span>
                                    </div>
                                  </button>
                                `;
                              })
                              .join("")
                      }
                      ${
                        filtered.length > visibleList.length
                          ? `<button type="button" class="btn btn-secondary btn-xs vts-load-more-btn" data-vts-action="load-more">
                               عرض المزيد (${filtered.length - visibleList.length} متبقي)
                             </button>`
                          : ""
                      }
                    </div>
                  </aside>

                  <!-- العمود الرئيسي: المشغّل وأدوات التحكم الدقيق بالتوقيت -->
                  <main class="vts-editor-main">
                    ${
                      !d
                        ? `<div class="la-empty-state">اختر سؤال فيديو من القائمة لبدء ضبط التوقيت ونقطة القطع.</div>`
                        : `
                          <!-- شريط التنقل السريع (السابق / التالي) -->
                          <div class="vts-nav-strip">
                            <div class="vts-nav-info">
                              <span class="vts-cat-pill">${escapeHtml(d.categoryName)}</span>
                              <span class="vts-id-tag" dir="ltr">${escapeHtml(d.id)}</span>
                              ${this._dirty ? `<span class="vts-dirty-pill">● غير محفوظ</span>` : ""}
                            </div>
                            <div class="vts-nav-btns">
                              <button type="button" class="btn btn-secondary btn-xs" data-vts-action="prev"${hasPrev ? "" : " disabled"}>
                                ⬅️ السابق
                              </button>
                              <button type="button" class="btn btn-secondary btn-xs" data-vts-action="next"${hasNext ? "" : " disabled"}>
                                التالي ➡️
                              </button>
                            </div>
                          </div>

                          <!-- حاوية مشغّل الفيديو 16:9 -->
                          <div class="vts-player-card">
                            <div class="vts-player-frame">
                              <div id="vts-player-stage" class="vts-player-stage"></div>
                            </div>

                            <!-- قراءة الوقت الحالي الفورية -->
                            <div class="vts-time-hud">
                              <div class="vts-hud-pill">
                                <span class="vts-hud-label">الوقت الآن</span>
                                <strong id="vts-live-clock" class="vts-hud-clock" dir="ltr">${escapeHtml(formatTimePrecise(this._currentTime))}</strong>
                                <span id="vts-live-sec" class="vts-hud-sec" dir="ltr">${roundTenth(this._currentTime).toFixed(1)} ث</span>
                              </div>
                              <div class="vts-hud-pill">
                                <span class="vts-hud-label">مدة الفيديو</span>
                                <strong id="vts-live-dur" class="vts-hud-dur" dir="ltr">${this._duration > 0 ? escapeHtml(formatTimePrecise(this._duration)) : "--:--.-"}</strong>
                              </div>
                            </div>

                            <!-- أزرار التحكم الدقيق بالوقت -->
                            <div class="vts-transport-bar" role="group" aria-label="تحكم دقيق بوقت الفيديو">
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="-5" dir="ltr">-5s</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="-1" dir="ltr">-1s</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="-0.5" dir="ltr">-0.5s</button>
                              <button type="button" class="vts-ctrl-btn is-primary" data-vts-action="toggle-play">${this._isPlaying ? "⏸ إيقاف" : "▶ تشغيل"}</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="0.5" dir="ltr">+0.5s</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="1" dir="ltr">+1s</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-nudge="5" dir="ltr">+5s</button>
                              <button type="button" class="vts-ctrl-btn" data-vts-action="mute" aria-pressed="${this._isMuted ? "true" : "false"}">${this._isMuted ? "🔇 مكتوم" : "🔊 الصوت"}</button>
                            </div>

                            <!-- الشريط الزمني البصري التفاعلي -->
                            <div class="vts-timeline-section">
                              <div
                                id="vts-timeline-bar"
                                class="vts-timeline-bar"
                                role="slider"
                                tabindex="0"
                                aria-label="الشريط الزمني البصري للفيديو — اضغط للانتقال لأي لحظة"
                                title="اضغط على أي موضع في الشريط للانتقال إليه"
                              >
                                <div id="vts-tl-q-seg" class="vts-tl-segment is-q" hidden></div>
                                <div id="vts-tl-a-seg" class="vts-tl-segment is-ans" hidden></div>
                                <div id="vts-tl-cutoff-pin" class="vts-tl-cutoff-pin" title="نقطة القطع (Zero-Leak)" hidden></div>
                                <div id="vts-tl-playhead" class="vts-tl-playhead" style="left:0%"></div>
                              </div>
                              <div id="vts-tl-legend" class="vts-tl-legend"></div>
                            </div>

                            <!-- أزرار الالتقاط بضغطة واحدة من اللحظة الحالية -->
                            <div class="vts-capture-grid">
                              <button type="button" class="vts-capture-btn is-q" data-vts-capture="start">
                                🎯 تعيين بداية السؤال من الآن
                              </button>
                              <button type="button" class="vts-capture-btn is-cut" data-vts-capture="cutoff">
                                ✂️ تعيين نقطة القطع (Zero-Leak) من الآن
                              </button>
                              <button type="button" class="vts-capture-btn is-ans" data-vts-capture="answerStart">
                                🎬 تعيين بداية الإجابة من الآن
                              </button>
                              <button type="button" class="vts-capture-btn is-ans-end" data-vts-capture="answerEnd">
                                🏁 تعيين نهاية الإجابة من الآن
                              </button>
                            </div>

                            <!-- أزرار المعاينة المباشرة قبل الحفظ -->
                            <div class="vts-preview-bar">
                              <button type="button" class="btn btn-amber btn-sm vts-preview-btn" data-vts-action="preview-zero-leak">
                                🔒 معاينة كلاعب (Zero-Leak)
                              </button>
                              <button type="button" class="btn btn-steal-win btn-sm vts-preview-btn" data-vts-action="preview-answer">
                                🎬 معاينة مشهد الإجابة
                              </button>
                            </div>
                            <div id="vts-preview-notice" class="vts-preview-notice"${this._previewNotice ? "" : " hidden"}>${escapeHtml(this._previewNotice)}</div>
                          </div>

                          <!-- حقول التوقيت الرقمية + تعديل الفيديو والسؤال والإجابة -->
                          <div class="vts-form-card">
                            <div class="vts-timings-grid">
                              <label class="vts-field">
                                <span class="vts-field-label">بداية مقطع السؤال (ثانية أو MM:SS)</span>
                                <input type="text" class="text-input" dir="ltr" data-vts-field="startTimeText" value="${escapeHtml(d.startTimeText)}" placeholder="0 أو 01:30" />
                              </label>
                              <label class="vts-field">
                                <span class="vts-field-label">نقطة القطع — نهاية السؤال Zero-Leak *</span>
                                <input type="text" class="text-input" dir="ltr" data-vts-field="cutoffTimeText" value="${escapeHtml(d.cutoffTimeText)}" placeholder="مثال: 258 أو 04:18" />
                              </label>
                              <label class="vts-field">
                                <span class="vts-field-label">بداية مقطع الإجابة (اختياري — الافتراضي: القطع)</span>
                                <input type="text" class="text-input" dir="ltr" data-vts-field="answerStartText" value="${escapeHtml(d.answerStartText)}" placeholder="تلقائي = نقطة القطع" />
                              </label>
                              <label class="vts-field">
                                <span class="vts-field-label">نهاية مقطع الإجابة (اختياري)</span>
                                <input type="text" class="text-input" dir="ltr" data-vts-field="answerEndText" value="${escapeHtml(d.answerEndText)}" placeholder="مثال: 268 أو 04:28" />
                              </label>
                            </div>

                            <div class="vts-source-row">
                              <label class="vts-field vts-field-grow">
                                <span class="vts-field-label">رابط أو معرّف الفيديو (YouTube ID / URL أو MP4)</span>
                                <input type="text" class="text-input" dir="ltr" data-vts-field="videoSourceInput" value="${escapeHtml(d.videoSourceInput)}" placeholder="4m8f8dLa_ig أو https://youtu.be/..." />
                              </label>
                              <label class="vts-field vts-field-mode">
                                <span class="vts-field-label">نوع المشهد</span>
                                <select class="text-input" data-vts-field="videoMode">
                                  <option value="scene-question"${d.videoMode === "scene-question" ? " selected" : ""}>🎥 سؤال على المشهد</option>
                                  <option value="complete-scene"${d.videoMode === "complete-scene" ? " selected" : ""}>🎬 أكمل المشهد</option>
                                </select>
                              </label>
                              <button type="button" class="btn btn-secondary btn-xs vts-reload-video-btn" data-vts-action="reload-video">
                                🔄 تحميل الفيديو
                              </button>
                            </div>

                            <div class="vts-text-fields">
                              <label class="vts-field">
                                <span class="vts-field-label">نص السؤال</span>
                                <textarea class="text-input vts-textarea" rows="2" data-vts-field="question">${escapeHtml(d.question)}</textarea>
                              </label>
                              <label class="vts-field">
                                <span class="vts-field-label">نص الإجابة</span>
                                <input type="text" class="text-input" data-vts-field="answer" value="${escapeHtml(d.answer)}" />
                              </label>
                            </div>

                            <div id="vts-feedback-slot" class="vts-feedback-box${this._validationError ? " is-error" : this._statusMessage ? ` is-${this._statusKind}` : ""}"${this._validationError || this._statusMessage ? "" : " hidden"} role="status" aria-live="polite">
                              ${escapeHtml(this._validationError ? `⚠️ ${this._validationError}` : this._statusMessage)}
                            </div>

                            <div class="vts-save-bar">
                              <button type="button" class="btn btn-primary btn-sm vts-save-btn" data-vts-action="save-firebase"${this._saving ? " disabled" : ""}>
                                ${this._saving ? "⏳ جاري الحفظ..." : "☁️ حفظ مباشر إلى Firebase"}
                              </button>
                              <button type="button" class="btn btn-secondary btn-sm" data-vts-action="reset-draft"${this._dirty ? "" : " disabled"}>
                                ↩️ تراجع عن التعديل
                              </button>
                            </div>
                          </div>
                        `
                    }
                  </main>
                </div>`
          }
        </div>
      `;

      this._bindEvents(slot, filtered, currentIdx);
      this._updateTimelineDOM();
    }

    _renderSidebarListOnly() {
      const slot = this._getSlot();
      if (!slot) return;
      const filtered = this._getFilteredItems();
      const totalCount = this._items.length;
      const currentIdx = filtered.findIndex((it) => it.id === this._selectedId);
      const visibleList = filtered.slice(0, this._listLimit);

      const drawerBtn = slot.querySelector('[data-vts-action="toggle-drawer"]');
      if (drawerBtn) {
        drawerBtn.textContent = `📋 قائمة الفيديوهات (${filtered.length}) ${this._mobileDrawerOpen ? "▲" : "▼"}`;
      }

      const metaEl = slot.querySelector(".vts-list-meta");
      if (metaEl) {
        metaEl.innerHTML = `
          <span>المعروض: <strong>${filtered.length}</strong> من ${totalCount}</span>
          ${currentIdx >= 0 ? `<span>السؤال <strong>${currentIdx + 1}</strong> / ${filtered.length}</span>` : ""}
        `;
      }

      slot.querySelectorAll("[data-vts-status]").forEach((btn) => {
        btn.classList.toggle("is-active", (btn.getAttribute("data-vts-status") || "all") === this._statusFilter);
      });

      const listEl = slot.querySelector(".vts-question-list");
      if (listEl) {
        listEl.innerHTML = `
          ${
            visibleList.length === 0
              ? `<div class="la-empty-state">لا توجد أسئلة فيديو مطابقة للفلتر الحالي.</div>`
              : visibleList
                  .map((it) => {
                    const isSel = it.id === this._selectedId;
                    const hasCut =
                      it.timing.questionEndTime !== null &&
                      it.timing.questionEndTime > it.timing.startTime;
                    return `
                      <button
                        type="button"
                        class="vts-q-item${isSel ? " is-selected" : ""}"
                        data-vts-select="${escapeHtml(it.id)}"
                        role="option"
                        aria-selected="${isSel ? "true" : "false"}"
                      >
                        <div class="vts-q-item-top">
                          <span class="vts-q-cat">${escapeHtml(it.categoryIcon)} ${escapeHtml(it.categoryName)}</span>
                          <div class="vts-q-badges">
                            ${it.hasFirebaseOverride ? `<span class="vts-mini-tag is-fb">☁️</span>` : ""}
                            <span class="vts-mini-tag ${hasCut ? "is-ok" : "is-missing"}" dir="ltr">
                              ${hasCut ? `${it.timing.startTime}–${it.timing.questionEndTime}s` : "بلا قطع"}
                            </span>
                          </div>
                        </div>
                        <div class="vts-q-item-text">${escapeHtml(it.question)}</div>
                        <div class="vts-q-item-sub">
                          <span>💡 ${escapeHtml(it.answer)}</span>
                        </div>
                      </button>
                    `;
                  })
                  .join("")
          }
          ${
            filtered.length > visibleList.length
              ? `<button type="button" class="btn btn-secondary btn-xs vts-load-more-btn" data-vts-action="load-more">
                   عرض المزيد (${filtered.length - visibleList.length} متبقي)
                 </button>`
              : ""
          }
        `;
        listEl.querySelectorAll("[data-vts-select]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-vts-select");
            if (id) this._selectItem(id);
          });
        });
        const moreBtn = listEl.querySelector('[data-vts-action="load-more"]');
        if (moreBtn) {
          moreBtn.addEventListener("click", () => {
            this._listLimit += PAGE_LIST_LIMIT;
            this._renderSidebarListOnly();
          });
        }
      }

      const prevBtn = slot.querySelector('[data-vts-action="prev"]');
      const nextBtn = slot.querySelector('[data-vts-action="next"]');
      if (prevBtn) prevBtn.disabled = !(currentIdx > 0);
      if (nextBtn) nextBtn.disabled = !(currentIdx >= 0 && currentIdx < filtered.length - 1);
    }

    _bindEvents(slot, filtered, currentIdx) {
      const searchInput = slot.querySelector("#vts-search-input");
      if (searchInput) {
        let timer = null;
        searchInput.addEventListener("input", () => {
          const val = searchInput.value;
          clearTimeout(timer);
          timer = setTimeout(() => {
            this._search = val;
            this._listLimit = PAGE_LIST_LIMIT;
            this._renderSidebarListOnly();
          }, 140);
        });
      }

      const catSelect = slot.querySelector("#vts-category-select");
      if (catSelect) {
        catSelect.addEventListener("change", () => {
          this._categoryFilter = catSelect.value || "all";
          this._listLimit = PAGE_LIST_LIMIT;
          this._renderSidebarListOnly();
        });
      }

      slot.querySelectorAll("[data-vts-status]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._statusFilter = btn.getAttribute("data-vts-status") || "all";
          this._listLimit = PAGE_LIST_LIMIT;
          this._renderSidebarListOnly();
        });
      });

      slot.querySelectorAll("[data-vts-select]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-vts-select");
          if (id) this._selectItem(id);
        });
      });

      const loadMoreBtn = slot.querySelector('[data-vts-action="load-more"]');
      if (loadMoreBtn) {
        loadMoreBtn.addEventListener("click", () => {
          this._listLimit += PAGE_LIST_LIMIT;
          this._renderSidebarListOnly();
        });
      }

      const drawerBtn = slot.querySelector('[data-vts-action="toggle-drawer"]');
      if (drawerBtn) {
        drawerBtn.addEventListener("click", () => {
          const curFiltered = this._getFilteredItems();
          this._mobileDrawerOpen = !this._mobileDrawerOpen;
          const sidebar = slot.querySelector(".vts-sidebar");
          if (sidebar) sidebar.classList.toggle("is-open", this._mobileDrawerOpen);
          drawerBtn.textContent = `📋 قائمة الفيديوهات (${curFiltered.length}) ${this._mobileDrawerOpen ? "▲" : "▼"}`;
        });
      }

      const exportBtn = slot.querySelector('[data-vts-action="export-json"]');
      if (exportBtn) {
        exportBtn.addEventListener("click", () => this._exportModifiedJson());
      }

      const prevBtn = slot.querySelector('[data-vts-action="prev"]');
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          const curFiltered = this._getFilteredItems();
          const idx = curFiltered.findIndex((it) => it.id === this._selectedId);
          if (idx > 0) this._selectItem(curFiltered[idx - 1].id);
        });
      }

      const nextBtn = slot.querySelector('[data-vts-action="next"]');
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          const curFiltered = this._getFilteredItems();
          const idx = curFiltered.findIndex((it) => it.id === this._selectedId);
          if (idx >= 0 && idx < curFiltered.length - 1) {
            this._selectItem(curFiltered[idx + 1].id);
          }
        });
      }

      // أزرار تحريك الوقت الدقيق
      slot.querySelectorAll("[data-vts-nudge]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const delta = Number(btn.getAttribute("data-vts-nudge")) || 0;
          this._previewMode = "free";
          const base = this._readPlayerTime();
          this._seekTo(base + delta);
        });
      });

      const playBtn = slot.querySelector('[data-vts-action="toggle-play"]');
      if (playBtn) playBtn.addEventListener("click", () => this._togglePlayPause());

      const muteBtn = slot.querySelector('[data-vts-action="mute"]');
      if (muteBtn) muteBtn.addEventListener("click", () => this._toggleMute());

      // الشريط الزمني البصري التفاعلي
      const tlBar = slot.querySelector("#vts-timeline-bar");
      if (tlBar) {
        const seekFromPointer = (ev) => {
          const rect = tlBar.getBoundingClientRect();
          if (!rect || rect.width <= 0) return;
          const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
          this._previewMode = "free";
          this._seekTo(ratio * this._getTimelineMaxSeconds());
        };
        tlBar.addEventListener("click", seekFromPointer);
        tlBar.addEventListener("keydown", (ev) => {
          if (ev.key === "ArrowRight") {
            ev.preventDefault();
            this._seekTo(this._readPlayerTime() + 1);
          } else if (ev.key === "ArrowLeft") {
            ev.preventDefault();
            this._seekTo(this._readPlayerTime() - 1);
          }
        });
      }

      // أزرار الالتقاط الفوري
      slot.querySelectorAll("[data-vts-capture]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this._draft) return;
          const which = btn.getAttribute("data-vts-capture");
          const cur = roundTenth(this._readPlayerTime());
          const fieldMap = {
            start: "startTimeText",
            cutoff: "cutoffTimeText",
            answerStart: "answerStartText",
            answerEnd: "answerEndText"
          };
          const prop = fieldMap[which];
          if (!prop) return;
          this._draft[prop] = String(cur);
          this._dirty = true;
          this._validationError = "";
          const inputEl = slot.querySelector(`[data-vts-field="${prop}"]`);
          if (inputEl) inputEl.value = String(cur);
          const resetBtn = slot.querySelector('[data-vts-action="reset-draft"]');
          if (resetBtn) resetBtn.disabled = false;
          this._updateTimelineDOM();
          this._renderValidationBox();
          showToast(`⏱️ تم التقاط الوقت ${formatTimePrecise(cur)} (${cur} ث)`, "info");
        });
      });

      // أزرار المعاينة
      const zeroLeakBtn = slot.querySelector('[data-vts-action="preview-zero-leak"]');
      if (zeroLeakBtn) zeroLeakBtn.addEventListener("click", () => this._startZeroLeakPreview());

      const answerPrevBtn = slot.querySelector('[data-vts-action="preview-answer"]');
      if (answerPrevBtn) answerPrevBtn.addEventListener("click", () => this._startAnswerPreview());

      // حقول النموذج
      slot.querySelectorAll("[data-vts-field]").forEach((el) => {
        const eventType = el.tagName === "SELECT" ? "change" : "input";
        el.addEventListener(eventType, () => {
          if (!this._draft) return;
          const field = el.getAttribute("data-vts-field");
          this._draft[field] = el.value;
          this._dirty = true;
          this._validationError = "";
          const resetBtn = slot.querySelector('[data-vts-action="reset-draft"]');
          if (resetBtn) resetBtn.disabled = false;
          if (
            field === "startTimeText" ||
            field === "cutoffTimeText" ||
            field === "answerStartText" ||
            field === "answerEndText"
          ) {
            this._updateTimelineDOM();
          }
          this._renderValidationBox();
        });
      });

      const reloadBtn = slot.querySelector('[data-vts-action="reload-video"]');
      if (reloadBtn) {
        reloadBtn.addEventListener("click", () => this._syncPlayerForSelected(true));
      }

      const saveBtn = slot.querySelector('[data-vts-action="save-firebase"]');
      if (saveBtn) {
        saveBtn.addEventListener("click", () => this._saveCurrentToFirebase());
      }

      const resetBtn = slot.querySelector('[data-vts-action="reset-draft"]');
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          if (this._selectedId) this._selectItem(this._selectedId);
        });
      }
    }
  }

  const controller = new VideoTimingStudioTab();

  window.TaaleelahVideoTimingStudio = {
    activate: () => controller.activate(),
    deactivate: () => controller.deactivate(),
    refresh: () => controller.activate()
  };
})();
